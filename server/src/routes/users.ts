import { Router } from 'express';
import { Chess } from 'chess.js';
import { prisma } from '../db.js';
import { requireAuth, findUserByName } from '../auth.js';
import { isOnline, onlineCount } from '../realtime/presence.js';
import { getLive, gameState, liveGames, userInLiveGame } from '../game/manager.js';
import { perfOf, GAME_PERFS } from '../util/perf.js';
import { detectOpening } from '../util/openings.js';

export const usersRouter = Router();

const userSelect = { id: true, username: true } as const;

export function gameSummary(g: any) {
  return {
    id: g.id,
    white: g.white ? { id: g.white.id, username: g.white.username } : null,
    black: g.black ? { id: g.black.id, username: g.black.username } : null,
    aiLevel: g.aiLevel, aiColor: g.aiColor,
    rated: g.rated, perf: g.perf, initialTime: g.initialTime, increment: g.increment,
    status: g.status, winner: g.winner, endReason: g.endReason,
    whiteRating: g.whiteRating, blackRating: g.blackRating, whiteRatingDiff: g.whiteRatingDiff, blackRatingDiff: g.blackRatingDiff,
    moves: g.moves, fen: g.fen, initialFen: g.initialFen, opening: g.opening, tournamentId: g.tournamentId,
    createdAt: g.createdAt, endedAt: g.endedAt,
  };
}

usersRouter.get('/stats', async (_req, res) => {
  const [users, games] = await Promise.all([prisma.user.count(), prisma.game.count()]);
  res.json({ online: onlineCount(), playing: liveGames().length, users, games });
});

usersRouter.get('/users/search', async (req, res) => {
  const q = String(req.query.q || '').toLowerCase().trim();
  if (q.length < 1) return res.json([]);
  const users = await prisma.user.findMany({ where: { usernameLower: { startsWith: q } }, select: userSelect, take: 10 });
  res.json(users.map((u) => ({ ...u, online: isOnline(u.id) })));
});

usersRouter.get('/users/:username', async (req, res) => {
  const u = await prisma.user.findUnique({
    where: { usernameLower: req.params.username.toLowerCase() },
    include: {
      ratings: true,
      teamMembers: { where: { role: { not: 'pending' } }, include: { team: { select: { name: true, slug: true } } } },
      _count: { select: { followers: true, following: true } },
    },
  });
  if (!u) return res.status(404).json({ error: 'Player not found' });
  const [history, recent, totalGames, puzzles] = await Promise.all([
    prisma.ratingHistory.findMany({ where: { userId: u.id }, orderBy: { createdAt: 'asc' }, take: 500, select: { perf: true, rating: true, createdAt: true } }),
    prisma.game.findMany({
      where: { OR: [{ whiteId: u.id }, { blackId: u.id }], status: { notIn: ['started', 'aborted'] } },
      orderBy: { createdAt: 'desc' }, take: 10, include: { white: { select: userSelect }, black: { select: userSelect } },
    }),
    prisma.game.count({ where: { OR: [{ whiteId: u.id }, { blackId: u.id }], status: { notIn: ['started', 'aborted'] } } }),
    prisma.puzzleRound.groupBy({ by: ['win'], where: { userId: u.id }, _count: true }),
  ]);
  let relation: any = null;
  if (req.user && req.user.id !== u.id) {
    const [fr, fol, blk] = await Promise.all([
      prisma.friendship.findFirst({ where: { OR: [{ requesterId: req.user.id, addresseeId: u.id }, { requesterId: u.id, addresseeId: req.user.id }] } }),
      prisma.follow.findUnique({ where: { followerId_followingId: { followerId: req.user.id, followingId: u.id } } }),
      prisma.block.findUnique({ where: { blockerId_blockedId: { blockerId: req.user.id, blockedId: u.id } } }),
    ]);
    relation = {
      friend: fr?.status === 'accepted' ? 'friends' : fr ? (fr.requesterId === req.user.id ? 'requested' : 'incoming') : 'none',
      following: !!fol,
      blocked: !!blk,
    };
  }
  const playing = userInLiveGame(u.id);
  res.json({
    id: u.id, username: u.username, bio: u.bio, country: u.country, role: u.role, createdAt: u.createdAt, lastSeenAt: u.lastSeenAt,
    online: isOnline(u.id), playingGameId: playing?.id || null,
    ratings: Object.fromEntries(u.ratings.map((r) => [r.perf, { rating: Math.round(r.rating), rd: Math.round(r.rd), games: r.games, wins: r.wins, losses: r.losses, draws: r.draws, provisional: r.rd > 110 }])),
    teams: u.teamMembers.map((m) => m.team),
    followers: u._count.followers, following: u._count.following,
    totalGames,
    puzzles: { solved: puzzles.find((p) => p.win)?._count || 0, failed: puzzles.find((p) => !p.win)?._count || 0 },
    history, recent: recent.map(gameSummary), relation,
  });
});

usersRouter.get('/users/:username/games', async (req, res) => {
  const u = await findUserByName(req.params.username);
  if (!u) return res.status(404).json({ error: 'Player not found' });
  const page = Math.max(1, Number(req.query.page) || 1);
  const filter = String(req.query.filter || 'all');
  const where: any = { OR: [{ whiteId: u.id }, { blackId: u.id }], status: { notIn: ['started', 'aborted'] } };
  if (filter === 'rated') where.rated = true;
  if (filter === 'computer') where.aiLevel = { not: null };
  if (GAME_PERFS.includes(filter as any)) where.perf = filter;
  const [games, total] = await Promise.all([
    prisma.game.findMany({ where, orderBy: { createdAt: 'desc' }, skip: (page - 1) * 20, take: 20, include: { white: { select: userSelect }, black: { select: userSelect } } }),
    prisma.game.count({ where }),
  ]);
  res.json({ games: games.map(gameSummary), total, page, pages: Math.ceil(total / 20) });
});

usersRouter.get('/games/live', (_req, res) => {
  res.json(
    liveGames()
      .sort((a, b) => b.white.rating + b.black.rating - (a.white.rating + a.black.rating))
      .slice(0, 12)
      .map((g) => ({ id: g.id, white: g.white, black: g.black, fen: g.chess.fen(), perf: g.perf, initialTime: g.initialMs / 1000, increment: g.incMs / 1000 })),
  );
});

usersRouter.get('/games/:id', async (req, res) => {
  const live = getLive(req.params.id);
  if (live) return res.json(gameState(live));
  const g = await prisma.game.findUnique({ where: { id: req.params.id }, include: { white: { select: userSelect }, black: { select: userSelect } } });
  if (!g) return res.status(404).json({ error: 'Game not found' });
  res.json({ ...gameSummary(g), live: false, moves: g.moves ? g.moves.split(' ') : [] });
});

usersRouter.get('/games/:id/pgn', async (req, res) => {
  const g = await prisma.game.findUnique({ where: { id: req.params.id }, include: { white: true, black: true } });
  if (!g) return res.status(404).send('Not found');
  const c = g.initialFen ? new Chess(g.initialFen) : new Chess();
  for (const s of g.moves ? g.moves.split(' ') : []) c.move(s);
  const ai = (lvl: number | null) => `QUESS AI level ${lvl}`;
  c.setHeader('Event', g.tournamentId ? 'QUESS tournament' : `${g.rated ? 'Rated' : 'Casual'} ${g.perf} game`);
  c.setHeader('Site', `QUESS /game/${g.id}`);
  c.setHeader('Date', g.createdAt.toISOString().slice(0, 10).replace(/-/g, '.'));
  c.setHeader('White', g.white?.username || (g.aiColor === 'white' ? ai(g.aiLevel) : 'Anonymous'));
  c.setHeader('Black', g.black?.username || (g.aiColor === 'black' ? ai(g.aiLevel) : 'Anonymous'));
  c.setHeader('Result', g.winner === 'white' ? '1-0' : g.winner === 'black' ? '0-1' : g.status === 'started' ? '*' : '1/2-1/2');
  c.setHeader('TimeControl', `${g.initialTime}+${g.increment}`);
  if (g.opening) c.setHeader('Opening', g.opening);
  res.type('application/x-chess-pgn').setHeader('Content-Disposition', `attachment; filename="quess_${g.id}.pgn"`).send(c.pgn());
});

/** Save a finished game against the computer (computer games are played in the browser). */
usersRouter.post('/games/computer', requireAuth, async (req, res) => {
  const { moves, aiLevel, color, winner, endReason, initialTime, increment, initialFen } = req.body || {};
  if (!Array.isArray(moves) || moves.length > 600) return res.status(400).json({ error: 'Invalid moves' });
  let c: Chess;
  try {
    c = initialFen ? new Chess(String(initialFen)) : new Chess();
    for (const m of moves) c.move(String(m));
  } catch {
    return res.status(400).json({ error: 'Illegal move list' });
  }
  const userColor = color === 'black' ? 'black' : 'white';
  const { newId } = await import('../util/ids.js');
  const it = Number(initialTime) || 0, inc = Number(increment) || 0;
  const opening = detectOpening(moves, initialFen || null);
  const g = await prisma.game.create({
    data: {
      id: newId(8),
      whiteId: userColor === 'white' ? req.user!.id : null,
      blackId: userColor === 'black' ? req.user!.id : null,
      aiLevel: Math.max(1, Math.min(8, Number(aiLevel) || 1)),
      aiColor: userColor === 'white' ? 'black' : 'white',
      rated: false,
      perf: it ? perfOf(it, inc) : 'classical',
      initialTime: it, increment: inc, initialFen: initialFen || null,
      fen: c.fen(), moves: moves.join(' '),
      status: ['mate', 'resign', 'timeout', 'draw', 'stalemate'].includes(endReason) ? endReason : 'draw',
      winner: winner === 'white' || winner === 'black' ? winner : null,
      endReason: String(endReason || 'draw').slice(0, 30),
      opening: opening ? `${opening.eco} ${opening.name}` : null,
      endedAt: new Date(),
    },
  });
  res.json({ id: g.id });
});

usersRouter.get('/leaderboard', async (req, res) => {
  const perf = String(req.query.perf || 'blitz');
  const rows = await prisma.rating.findMany({
    where: { perf, games: { gt: 0 } },
    orderBy: { rating: 'desc' },
    take: 100,
    include: { user: { select: userSelect } },
  });
  res.json(rows.map((r, i) => ({
    rank: i + 1, userId: r.userId, username: r.user.username, rating: Math.round(r.rating), rd: Math.round(r.rd),
    games: r.games, provisional: r.rd > 110, online: isOnline(r.userId),
  })));
});

usersRouter.get('/leaderboard/top', async (_req, res) => {
  const out: Record<string, any[]> = {};
  for (const perf of [...GAME_PERFS, 'puzzle']) {
    const rows = await prisma.rating.findMany({ where: { perf, games: { gt: 0 } }, orderBy: { rating: 'desc' }, take: 5, include: { user: { select: userSelect } } });
    out[perf] = rows.map((r) => ({ username: r.user.username, rating: Math.round(r.rating), provisional: r.rd > 110 }));
  }
  res.json(out);
});
