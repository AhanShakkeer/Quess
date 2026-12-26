import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../db.js';
import { requireAuth } from '../auth.js';
import { newId } from '../util/ids.js';
import { perfOf, validTimeControl } from '../util/perf.js';
import { getRating } from '../game/ratings.js';
import { liveGames } from '../game/manager.js';
import { computeStandings, notifyTour, startTournamentNow } from '../tournament/manager.js';

export const tournamentsRouter = Router();

const CreateSchema = z.object({
  name: z.string().trim().min(3).max(40),
  system: z.enum(['arena', 'swiss']),
  description: z.string().max(500).optional().default(''),
  initialTime: z.number().int(),
  increment: z.number().int(),
  rated: z.boolean().default(true),
  startsInMinutes: z.number().min(0).max(60 * 24 * 7).default(5),
  durationMin: z.number().int().min(5).max(360).default(30),
  nbRounds: z.number().int().min(1).max(15).default(5),
  roundInterval: z.number().int().min(5).max(600).default(20),
  teamId: z.string().optional(),
});

function tourView(t: any) {
  return {
    id: t.id, name: t.name, system: t.system, description: t.description, initialTime: t.initialTime, increment: t.increment,
    rated: t.rated, perf: t.perf, startsAt: t.startsAt, durationMin: t.durationMin, nbRounds: t.nbRounds, roundInterval: t.roundInterval,
    currentRound: t.currentRound, nextRoundAt: t.nextRoundAt, status: t.status, finishedAt: t.finishedAt,
    createdBy: t.createdBy ? { id: t.createdBy.id, username: t.createdBy.username } : undefined,
    winner: t.winner || null, nbPlayers: t._count?.players ?? t.players?.length ?? 0, teamId: t.teamId,
  };
}

tournamentsRouter.get('/tournaments', async (_req, res) => {
  const include = { createdBy: { select: { id: true, username: true } }, _count: { select: { players: true } } };
  const [started, created, finished] = await Promise.all([
    prisma.tournament.findMany({ where: { status: 'started' }, include, orderBy: { startsAt: 'desc' } }),
    prisma.tournament.findMany({ where: { status: 'created' }, include, orderBy: { startsAt: 'asc' }, take: 50 }),
    prisma.tournament.findMany({ where: { status: 'finished' }, include, orderBy: { finishedAt: 'desc' }, take: 30 }),
  ]);
  const winnerIds = finished.map((t) => t.winnerId).filter(Boolean) as string[];
  const winners = await prisma.user.findMany({ where: { id: { in: winnerIds } }, select: { id: true, username: true } });
  const wmap = new Map(winners.map((w) => [w.id, w]));
  res.json({
    started: started.map(tourView),
    created: created.map(tourView),
    finished: finished.map((t) => tourView({ ...t, winner: t.winnerId ? wmap.get(t.winnerId) : null })),
  });
});

tournamentsRouter.post('/tournaments', requireAuth, async (req, res) => {
  const parsed = CreateSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0].path.join('.') + ': ' + parsed.error.issues[0].message });
  const d = parsed.data;
  if (!validTimeControl(d.initialTime, d.increment)) return res.status(400).json({ error: 'Invalid time control' });
  if (d.teamId) {
    const m = await prisma.teamMember.findUnique({ where: { teamId_userId: { teamId: d.teamId, userId: req.user!.id } } });
    if (m?.role !== 'leader') return res.status(403).json({ error: 'Only team leaders can create team tournaments.' });
  }
  const t = await prisma.tournament.create({
    data: {
      id: newId(8), name: d.name, system: d.system, description: d.description, createdById: req.user!.id,
      initialTime: d.initialTime, increment: d.increment, rated: d.rated, perf: perfOf(d.initialTime, d.increment),
      startsAt: new Date(Date.now() + d.startsInMinutes * 60_000), durationMin: d.durationMin, nbRounds: d.nbRounds,
      roundInterval: d.roundInterval, teamId: d.teamId || null,
    },
  });
  // The creator joins automatically.
  const r = await getRating(req.user!.id, t.perf);
  await prisma.tournamentPlayer.create({ data: { tournamentId: t.id, userId: req.user!.id, rating: Math.round(r.rating) } });
  res.json({ id: t.id });
});

tournamentsRouter.get('/tournaments/:id', async (req, res) => {
  const t = await prisma.tournament.findUnique({ where: { id: req.params.id }, include: { createdBy: { select: { id: true, username: true } }, _count: { select: { players: true } } } });
  if (!t) return res.status(404).json({ error: 'Tournament not found' });
  const standings = await computeStandings(t.id);
  const ongoing = liveGames()
    .filter((g) => g.tournamentId === t.id)
    .map((g) => ({ id: g.id, white: g.white, black: g.black, fen: g.chess.fen(), round: g.swissRound }));
  const recentGames = await prisma.game.findMany({
    where: { tournamentId: t.id, status: { not: 'started' } }, orderBy: { endedAt: 'desc' }, take: 30,
    include: { white: { select: { username: true } }, black: { select: { username: true } } },
  });
  const winner = t.winnerId ? await prisma.user.findUnique({ where: { id: t.winnerId }, select: { id: true, username: true } }) : null;
  const me = req.user ? standings.find((s) => s.userId === req.user!.id) : null;
  const team = t.teamId ? await prisma.team.findUnique({ where: { id: t.teamId }, select: { name: true, slug: true } }) : null;
  res.json({
    ...tourView({ ...t, winner }), team,
    standings: standings.map(({ sheet, ...rest }) => ({ ...rest, sheet: sheet.map((e: any) => ({ r: e.r, p: e.p, f: e.f, b: e.b, g: e.g, round: e.round })) })),
    ongoing,
    recentGames: recentGames.map((g) => ({ id: g.id, white: g.white?.username, black: g.black?.username, winner: g.winner, round: g.swissRound })),
    joined: !!me && !me.withdrawn,
    serverNow: Date.now(),
  });
});

tournamentsRouter.post('/tournaments/:id/join', requireAuth, async (req, res) => {
  const t = await prisma.tournament.findUnique({ where: { id: req.params.id } });
  if (!t || t.status === 'finished') return res.status(400).json({ error: 'This tournament is over.' });
  if (t.system === 'swiss' && t.status === 'started') return res.status(400).json({ error: 'This Swiss tournament has already started.' });
  if (t.teamId) {
    const m = await prisma.teamMember.findUnique({ where: { teamId_userId: { teamId: t.teamId, userId: req.user!.id } } });
    if (!m || m.role === 'pending') return res.status(403).json({ error: 'Only team members can join this tournament.' });
  }
  const r = await getRating(req.user!.id, t.perf);
  await prisma.tournamentPlayer.upsert({
    where: { tournamentId_userId: { tournamentId: t.id, userId: req.user!.id } },
    update: { withdrawn: false },
    create: { tournamentId: t.id, userId: req.user!.id, rating: Math.round(r.rating) },
  });
  notifyTour(t.id);
  res.json({ ok: true });
});

tournamentsRouter.post('/tournaments/:id/withdraw', requireAuth, async (req, res) => {
  const t = await prisma.tournament.findUnique({ where: { id: req.params.id } });
  if (!t) return res.status(404).json({ error: 'Not found' });
  if (t.status === 'created') {
    await prisma.tournamentPlayer.deleteMany({ where: { tournamentId: t.id, userId: req.user!.id } });
  } else {
    await prisma.tournamentPlayer.updateMany({ where: { tournamentId: t.id, userId: req.user!.id }, data: { withdrawn: true } });
  }
  notifyTour(t.id);
  res.json({ ok: true });
});

tournamentsRouter.post('/tournaments/:id/start', requireAuth, async (req, res) => {
  const t = await prisma.tournament.findUnique({ where: { id: req.params.id } });
  if (!t) return res.status(404).json({ error: 'Not found' });
  if (t.createdById !== req.user!.id && req.user!.role !== 'admin') return res.status(403).json({ error: 'Only the creator can start it early.' });
  await startTournamentNow(t.id);
  res.json({ ok: true });
});
