import { Router } from 'express';
import { prisma } from '../db.js';
import { requireAuth, findUserByName } from '../auth.js';
import { newId } from '../util/ids.js';
import { perfOf, validTimeControl } from '../util/perf.js';
import { createGame } from '../game/manager.js';
import { emitToUser } from '../realtime/presence.js';
import { glickoUpdate } from '../util/glicko2.js';
import { getRating } from '../game/ratings.js';
import { lichessExplorer, fenKey, openingByFen } from '../util/openings.js';

export const playRouter = Router();

/* ---------------- Challenges (friend invites & invitation links) ---------------- */

function challengeView(c: any) {
  return {
    id: c.id, status: c.status, gameId: c.gameId, initialTime: c.initialTime, increment: c.increment, rated: c.rated, color: c.color,
    perf: perfOf(c.initialTime, c.increment),
    challenger: c.challenger ? { id: c.challenger.id, username: c.challenger.username } : null,
    destUser: c.destUser ? { id: c.destUser.id, username: c.destUser.username } : null,
    createdAt: c.createdAt,
  };
}

playRouter.post('/challenges', requireAuth, async (req, res) => {
  const initialTime = Math.round(Number(req.body?.initialTime));
  const increment = Math.round(Number(req.body?.increment));
  if (!validTimeControl(initialTime, increment)) return res.status(400).json({ error: 'Invalid time control' });
  let destUserId: string | null = null;
  if (req.body?.username) {
    const dest = await findUserByName(req.body.username);
    if (!dest) return res.status(404).json({ error: 'Player not found' });
    if (dest.id === req.user!.id) return res.status(400).json({ error: 'You cannot challenge yourself' });
    const blocked = await prisma.block.findUnique({ where: { blockerId_blockedId: { blockerId: dest.id, blockedId: req.user!.id } } });
    if (blocked) return res.status(403).json({ error: 'This player does not accept your challenges.' });
    destUserId = dest.id;
  }
  const c = await prisma.challenge.create({
    data: {
      id: newId(8), challengerId: req.user!.id, destUserId, initialTime, increment, rated: !!req.body?.rated,
      color: ['white', 'black'].includes(req.body?.color) ? req.body.color : 'random',
    },
    include: { challenger: true, destUser: true },
  });
  if (destUserId) emitToUser(destUserId, 'challenge:new', challengeView(c));
  res.json(challengeView(c));
});

playRouter.get('/challenges', requireAuth, async (req, res) => {
  const since = new Date(Date.now() - 24 * 3600_000);
  const [incoming, outgoing] = await Promise.all([
    prisma.challenge.findMany({ where: { destUserId: req.user!.id, status: 'pending', createdAt: { gte: since } }, include: { challenger: true, destUser: true }, orderBy: { createdAt: 'desc' } }),
    prisma.challenge.findMany({ where: { challengerId: req.user!.id, status: 'pending', createdAt: { gte: since } }, include: { challenger: true, destUser: true }, orderBy: { createdAt: 'desc' } }),
  ]);
  res.json({ incoming: incoming.map(challengeView), outgoing: outgoing.map(challengeView) });
});

playRouter.get('/challenges/:id', async (req, res) => {
  const c = await prisma.challenge.findUnique({ where: { id: req.params.id }, include: { challenger: true, destUser: true } });
  if (!c) return res.status(404).json({ error: 'Challenge not found' });
  res.json(challengeView(c));
});

playRouter.post('/challenges/:id/accept', requireAuth, async (req, res) => {
  const c = await prisma.challenge.findUnique({ where: { id: req.params.id } });
  if (!c || c.status !== 'pending') return res.status(400).json({ error: 'This challenge is no longer available.' });
  if (c.challengerId === req.user!.id) return res.status(400).json({ error: 'You cannot accept your own challenge. Send the link to a friend.' });
  if (c.destUserId && c.destUserId !== req.user!.id) return res.status(403).json({ error: 'This challenge is for another player.' });
  // Atomically claim the challenge so two people cannot accept the same link.
  const claimed = await prisma.challenge.updateMany({ where: { id: c.id, status: 'pending' }, data: { status: 'accepted' } });
  if (!claimed.count) return res.status(400).json({ error: 'This challenge was already accepted.' });
  const challengerWhite = c.color === 'white' ? true : c.color === 'black' ? false : Math.random() < 0.5;
  const g = await createGame({
    whiteId: challengerWhite ? c.challengerId : req.user!.id,
    blackId: challengerWhite ? req.user!.id : c.challengerId,
    initialTime: c.initialTime, increment: c.increment, rated: c.rated,
  });
  await prisma.challenge.update({ where: { id: c.id }, data: { gameId: g.id, destUserId: req.user!.id } });
  emitToUser(c.challengerId, 'challenge:accepted', { id: c.id, gameId: g.id });
  res.json({ gameId: g.id });
});

playRouter.post('/challenges/:id/decline', requireAuth, async (req, res) => {
  const c = await prisma.challenge.findUnique({ where: { id: req.params.id } });
  if (!c || c.status !== 'pending') return res.json({ ok: true });
  if (c.challengerId === req.user!.id) {
    await prisma.challenge.update({ where: { id: c.id }, data: { status: 'canceled' } });
  } else if (!c.destUserId || c.destUserId === req.user!.id) {
    await prisma.challenge.update({ where: { id: c.id }, data: { status: 'declined' } });
    emitToUser(c.challengerId, 'challenge:declined', { id: c.id, by: req.user!.username });
  }
  res.json({ ok: true });
});

/* ---------------- Puzzles ---------------- */

const DIFFICULTY: Record<string, number> = { easiest: -600, easier: -300, normal: 0, harder: 300, hardest: 600 };

function puzzleView(p: any) {
  return { id: p.id, fen: p.fen, moves: p.moves.split(' '), rating: p.rating, plays: p.plays, themes: p.themes.split(' ').filter(Boolean), gameUrl: p.gameUrl, opening: p.opening };
}

playRouter.get('/puzzles/daily', async (_req, res) => {
  const date = new Date().toISOString().slice(0, 10);
  let d = await prisma.dailyPuzzle.findUnique({ where: { date } });
  if (!d) {
    const used = (await prisma.dailyPuzzle.findMany({ select: { puzzleId: true } })).map((x) => x.puzzleId);
    const cands = await prisma.puzzle.findMany({
      where: { rating: { gte: 1500, lte: 2200 }, popularity: { gte: 90 }, id: { notIn: used } }, select: { id: true },
    });
    const pool = cands.length ? cands : await prisma.puzzle.findMany({ select: { id: true }, take: 500 });
    const pick = pool[Math.floor(Math.random() * pool.length)];
    d = await prisma.dailyPuzzle.upsert({ where: { date }, update: {}, create: { date, puzzleId: pick.id } });
  }
  const p = await prisma.puzzle.findUniqueOrThrow({ where: { id: d.puzzleId } });
  res.json({ ...puzzleView(p), date });
});

playRouter.get('/puzzles/themes', async (_req, res) => {
  const all = await prisma.puzzle.findMany({ select: { themes: true } });
  const counts: Record<string, number> = {};
  for (const p of all) for (const t of p.themes.split(' ')) if (t) counts[t] = (counts[t] || 0) + 1;
  res.json(Object.entries(counts).filter(([, n]) => n >= 20).sort((a, b) => b[1] - a[1]).map(([theme, count]) => ({ theme, count })));
});

playRouter.get('/puzzles/next', async (req, res) => {
  const offset = DIFFICULTY[String(req.query.difficulty || 'normal')] ?? 0;
  const theme = String(req.query.theme || '').replace(/[^a-zA-Z0-9]/g, '');
  let base = 1500;
  let exclude: string[] = [];
  if (req.user) {
    base = (await getRating(req.user.id, 'puzzle')).rating;
    exclude = (await prisma.puzzleRound.findMany({ where: { userId: req.user.id }, select: { puzzleId: true }, orderBy: { createdAt: 'desc' }, take: 2000 })).map((r) => r.puzzleId);
  }
  const target = Math.round(base + offset);
  for (const range of [100, 200, 400, 800, 3000]) {
    const where: any = { rating: { gte: target - range, lte: target + range }, id: { notIn: exclude } };
    if (theme) where.themes = { contains: theme };
    const count = await prisma.puzzle.count({ where });
    if (!count) continue;
    const p = await prisma.puzzle.findFirst({ where, skip: Math.floor(Math.random() * count) });
    if (p) return res.json(puzzleView(p));
  }
  res.status(404).json({ error: 'No more puzzles for this filter. Try another theme or difficulty.' });
});

playRouter.get('/puzzles/history', requireAuth, async (req, res) => {
  const rounds = await prisma.puzzleRound.findMany({ where: { userId: req.user!.id }, orderBy: { createdAt: 'desc' }, take: 50, include: { puzzle: { select: { id: true, rating: true, themes: true } } } });
  res.json(rounds);
});

playRouter.get('/puzzles/:id', async (req, res) => {
  const p = await prisma.puzzle.findUnique({ where: { id: req.params.id } });
  if (!p) return res.status(404).json({ error: 'Puzzle not found' });
  res.json(puzzleView(p));
});

playRouter.post('/puzzles/:id/result', async (req, res) => {
  const p = await prisma.puzzle.findUnique({ where: { id: req.params.id } });
  if (!p) return res.status(404).json({ error: 'Puzzle not found' });
  const win = !!req.body?.win;
  if (!req.user) return res.json({ ok: true, guest: true });
  const already = await prisma.puzzleRound.findUnique({ where: { userId_puzzleId: { userId: req.user.id, puzzleId: p.id } } });
  const r = await getRating(req.user.id, 'puzzle');
  if (already) return res.json({ ok: true, rating: Math.round(r.rating), ratingDiff: 0, repeated: true });
  const n = glickoUpdate(r, { rating: p.rating, rd: Math.max(60, p.rd), vol: 0.06 }, win ? 1 : 0);
  const diff = Math.round(n.rating) - Math.round(r.rating);
  await prisma.$transaction([
    prisma.rating.update({ where: { id: r.id }, data: { rating: n.rating, rd: n.rd, vol: n.vol, games: { increment: 1 }, [win ? 'wins' : 'losses']: { increment: 1 } } }),
    prisma.puzzleRound.create({ data: { userId: req.user.id, puzzleId: p.id, win, ratingDiff: diff } }),
    prisma.ratingHistory.create({ data: { userId: req.user.id, perf: 'puzzle', rating: Math.round(n.rating) } }),
  ]);
  res.json({ ok: true, rating: Math.round(n.rating), ratingDiff: diff });
});

/* ---------------- Opening explorer ---------------- */

playRouter.get('/explorer', async (req, res) => {
  const fen = String(req.query.fen || 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1');
  const key = fenKey(fen);
  const source = String(req.query.source || 'lichess');
  let moves: { uci: string; san: string; white: number; draws: number; black: number }[];
  if (source === 'quess') {
    const rows = await prisma.explorerMove.findMany({ where: { fen: key } });
    moves = rows.map((r) => ({ uci: r.uci, san: r.san, white: r.white, draws: r.draws, black: r.black }));
  } else {
    moves = (lichessExplorer[key] || []).map(([uci, san, white, draws, black]) => ({ uci, san, white, draws, black }));
  }
  moves.sort((a, b) => b.white + b.draws + b.black - (a.white + a.draws + a.black));
  res.json({ opening: openingByFen(fen), moves });
});

playRouter.get('/openings/lookup', (req, res) => {
  res.json(openingByFen(String(req.query.fen || '')));
});
