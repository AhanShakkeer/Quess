import { prisma } from '../db.js';
import { getIO } from '../realtime/presence.js';
import { createGame, onGameEnd, userInLiveGame, liveGames, type LiveGame } from '../game/manager.js';

/**
 * Tournament engine.
 * - Arena: players are paired continuously while the arena runs. Win = 2, draw = 1, loss = 0.
 *   Two wins in a row puts you "on fire" (points doubled). Berserk (half clock) wins earn +1.
 * - Swiss: fixed number of rounds; players with similar scores are paired, no repeat opponents.
 *   Win = 1, draw = 0.5, bye = 1. Tiebreak = Buchholz (sum of opponents' scores).
 */

interface SheetEntry {
  g?: string;       // game id
  o?: string;       // opponent user id
  c?: 'w' | 'b';    // colour played
  r: 'w' | 'd' | 'l' | 'bye';
  p: number;        // points earned
  f?: boolean;      // on fire (arena)
  b?: boolean;      // berserk (arena)
  round?: number;   // swiss round
}

const busy = new Set<string>();
const lastGameEnd = new Map<string, number>(); // `${tourId}:${userId}` -> time

export function notifyTour(id: string) {
  getIO().to(`tour:${id}`).emit('tour:update', { id });
}

const sheetOf = (tp: { sheet: unknown }): SheetEntry[] => (Array.isArray(tp.sheet) ? (tp.sheet as unknown as SheetEntry[]) : []);

onGameEnd(async (g: LiveGame) => {
  if (!g.tournamentId) return;
  if (g.status === 'aborted') return;
  const t = await prisma.tournament.findUnique({ where: { id: g.tournamentId } });
  if (!t) return;
  const players = await prisma.tournamentPlayer.findMany({
    where: { tournamentId: t.id, userId: { in: [g.white.id, g.black.id] } },
  });
  for (const tp of players) {
    const color: 'w' | 'b' = tp.userId === g.white.id ? 'w' : 'b';
    const won = g.winner === (color === 'w' ? 'white' : 'black');
    const r: SheetEntry['r'] = g.winner === null ? 'd' : won ? 'w' : 'l';
    const sheet = sheetOf(tp);
    const opp = color === 'w' ? g.black.id : g.white.id;
    let p: number;
    let entry: SheetEntry;
    if (t.system === 'arena') {
      const fire = sheet.length >= 2 && sheet[sheet.length - 1].r === 'w' && sheet[sheet.length - 2].r === 'w';
      p = r === 'w' ? 2 : r === 'd' ? 1 : 0;
      if (fire) p *= 2;
      const zerk = g.berserk[color];
      if (zerk && r === 'w' && g.sans.length >= 14) p += 1;
      entry = { g: g.id, o: opp, c: color, r, p, f: fire, b: zerk };
    } else {
      p = r === 'w' ? 1 : r === 'd' ? 0.5 : 0;
      entry = { g: g.id, o: opp, c: color, r, p, round: g.swissRound ?? t.currentRound };
    }
    sheet.push(entry);
    await prisma.tournamentPlayer.update({ where: { id: tp.id }, data: { sheet: sheet as any, score: { increment: p } } });
    lastGameEnd.set(`${t.id}:${tp.userId}`, Date.now());
  }
  notifyTour(t.id);
  if (t.system === 'swiss') await checkSwissRound(t.id);
});

async function readyUserIds(tourId: string): Promise<Set<string>> {
  const sockets = await getIO().in(`tour:${tourId}`).fetchSockets();
  return new Set(sockets.map((s) => s.data.userId).filter(Boolean));
}

async function pairArena(tourId: string) {
  const t = await prisma.tournament.findUnique({ where: { id: tourId }, include: { players: true } });
  if (!t || t.status !== 'started') return;
  const ready = await readyUserIds(t.id);
  const now = Date.now();
  const waiting = t.players.filter(
    (p) => !p.withdrawn && ready.has(p.userId) && !userInLiveGame(p.userId) && now - (lastGameEnd.get(`${t.id}:${p.userId}`) || 0) > 3000,
  );
  if (waiting.length < 2) return;
  waiting.sort((a, b) => b.score - a.score || b.rating - a.rating);
  const lastOpp = (p: (typeof waiting)[number]) => sheetOf(p).at(-1)?.o;
  const used = new Set<string>();
  for (let i = 0; i < waiting.length; i++) {
    const a = waiting[i];
    if (used.has(a.userId)) continue;
    let partner: (typeof waiting)[number] | undefined;
    for (let j = i + 1; j < waiting.length; j++) {
      const b = waiting[j];
      if (used.has(b.userId)) continue;
      if (lastOpp(a) === b.userId && waiting.length > 2) continue; // avoid immediate rematch
      partner = b;
      break;
    }
    if (!partner) continue;
    used.add(a.userId);
    used.add(partner.userId);
    const whites = (p: typeof a) => sheetOf(p).filter((e) => e.c === 'w').length - sheetOf(p).filter((e) => e.c === 'b').length;
    const aWhite = whites(a) < whites(partner) || (whites(a) === whites(partner) && Math.random() < 0.5);
    await createGame({
      whiteId: aWhite ? a.userId : partner.userId,
      blackId: aWhite ? partner.userId : a.userId,
      initialTime: t.initialTime,
      increment: t.increment,
      rated: t.rated,
      tournamentId: t.id,
      tournamentSystem: 'arena',
    });
  }
  notifyTour(t.id);
}

async function startSwissRound(tourId: string, round: number) {
  if (busy.has(tourId)) return;
  busy.add(tourId);
  try {
    await startSwissRoundInner(tourId, round);
  } finally {
    busy.delete(tourId);
  }
}

async function startSwissRoundInner(tourId: string, round: number) {
  const t = await prisma.tournament.findUnique({ where: { id: tourId }, include: { players: true } });
  if (!t) return;
  const active = t.players.filter((p) => !p.withdrawn);
  if (active.length < 2) { busy.delete(tourId); return finishTournament(t.id); }
  active.sort((a, b) => b.score - a.score || b.rating - a.rating);
  const opps = new Map<string, Set<string>>(active.map((p) => [p.userId, new Set(sheetOf(p).map((e) => e.o).filter(Boolean) as string[])]));
  const balance = (p: (typeof active)[number]) => sheetOf(p).reduce((s, e) => s + (e.c === 'w' ? 1 : e.c === 'b' ? -1 : 0), 0);

  let pool = [...active];
  // Bye for the lowest-ranked player who has not had one yet.
  if (pool.length % 2 === 1) {
    let idx = pool.length - 1;
    for (let i = pool.length - 1; i >= 0; i--) {
      if (!sheetOf(pool[i]).some((e) => e.r === 'bye')) { idx = i; break; }
    }
    const byePlayer = pool[idx];
    pool.splice(idx, 1);
    const sheet = [...sheetOf(byePlayer), { r: 'bye', p: 1, round } as SheetEntry];
    await prisma.tournamentPlayer.update({ where: { id: byePlayer.id }, data: { sheet: sheet as any, score: { increment: 1 } } });
  }
  const pairs: [typeof pool[number], typeof pool[number]][] = [];
  while (pool.length) {
    const a = pool.shift()!;
    let j = pool.findIndex((b) => !opps.get(a.userId)!.has(b.userId));
    if (j < 0) j = 0;
    const b = pool.splice(j, 1)[0];
    pairs.push([a, b]);
  }
  await prisma.tournament.update({ where: { id: t.id }, data: { currentRound: round, nextRoundAt: null } });
  for (const [a, b] of pairs) {
    const aWhite = balance(a) < balance(b) || (balance(a) === balance(b) && Math.random() < 0.5);
    await createGame({
      whiteId: aWhite ? a.userId : b.userId,
      blackId: aWhite ? b.userId : a.userId,
      initialTime: t.initialTime,
      increment: t.increment,
      rated: t.rated,
      tournamentId: t.id,
      tournamentSystem: 'swiss',
      swissRound: round,
    });
  }
  notifyTour(t.id);
}

async function checkSwissRound(tourId: string) {
  if (busy.has(tourId)) return;
  busy.add(tourId);
  try {
    const t = await prisma.tournament.findUnique({ where: { id: tourId } });
    if (!t || t.status !== 'started' || t.currentRound === 0 || t.nextRoundAt) return;
    const ongoing = liveGames().some((g) => g.tournamentId === t.id);
    if (ongoing) return;
    if (t.currentRound >= t.nbRounds) return finishTournament(t.id);
    await prisma.tournament.update({ where: { id: t.id }, data: { nextRoundAt: new Date(Date.now() + t.roundInterval * 1000) } });
    notifyTour(t.id);
  } finally {
    busy.delete(tourId);
  }
}

export async function computeStandings(tourId: string) {
  const t = await prisma.tournament.findUnique({
    where: { id: tourId },
    include: { players: { include: { user: { select: { username: true } } } } },
  });
  if (!t) return [];
  const scoreBy = new Map<string, number>(t.players.map((p) => [p.userId, p.score]));
  const rows = t.players.map((p) => {
    const sheet = sheetOf(p);
    const buchholz = sheet.reduce((s, e) => s + (e.o ? scoreBy.get(e.o) || 0 : 0), 0);
    const games = sheet.filter((e) => e.r !== 'bye').length;
    const wins = sheet.filter((e) => e.r === 'w').length;
    const fire = t.system === 'arena' && sheet.length >= 2 && sheet.at(-1)!.r === 'w' && sheet.at(-2)!.r === 'w';
    return {
      userId: p.userId, username: p.user.username, rating: p.rating, score: p.score, withdrawn: p.withdrawn,
      sheet, games, wins, fire, tieBreak: t.system === 'swiss' ? buchholz : wins, rank: 0,
    };
  });
  rows.sort((a, b) => b.score - a.score || b.tieBreak - a.tieBreak || b.rating - a.rating);
  rows.forEach((r, i) => (r.rank = i + 1));
  return rows;
}

export async function finishTournament(tourId: string) {
  const t = await prisma.tournament.findUnique({ where: { id: tourId } });
  if (!t || t.status === 'finished') return;
  const rows = await computeStandings(tourId);
  await prisma.$transaction([
    ...rows.map((r) => prisma.tournamentPlayer.updateMany({ where: { tournamentId: tourId, userId: r.userId }, data: { rank: r.rank, tieBreak: r.tieBreak } })),
    prisma.tournament.update({
      where: { id: tourId },
      data: { status: 'finished', finishedAt: new Date(), winnerId: rows[0] && rows[0].games > 0 ? rows[0].userId : null, nextRoundAt: null },
    }),
  ]);
  notifyTour(tourId);
  getIO().to(`tour:${tourId}`).emit('tour:finished', { id: tourId });
}

export async function startTournamentNow(tourId: string) {
  const t = await prisma.tournament.findUnique({ where: { id: tourId }, include: { players: true } });
  if (!t || t.status !== 'created') return;
  if (t.system === 'swiss' && t.players.filter((p) => !p.withdrawn).length < 2) {
    await finishTournament(t.id);
    return;
  }
  await prisma.tournament.update({ where: { id: t.id }, data: { status: 'started', startsAt: new Date() } });
  if (t.system === 'swiss') await startSwissRound(t.id, 1);
  notifyTour(t.id);
}

async function tick() {
  const now = new Date();
  const due = await prisma.tournament.findMany({ where: { status: 'created', startsAt: { lte: now } } });
  for (const t of due) await startTournamentNow(t.id);

  const running = await prisma.tournament.findMany({ where: { status: 'started' } });
  for (const t of running) {
    if (t.system === 'arena') {
      const endAt = t.startsAt.getTime() + t.durationMin * 60_000;
      if (Date.now() >= endAt) await finishTournament(t.id);
      else if (endAt - Date.now() > 20_000) await pairArena(t.id);
    } else {
      if (t.nextRoundAt && t.nextRoundAt <= now) await startSwissRound(t.id, t.currentRound + 1);
      else if (!t.nextRoundAt) await checkSwissRound(t.id);
    }
  }
}

export function startTournamentLoop() {
  let running = false;
  setInterval(async () => {
    if (running) return;
    running = true;
    try { await tick(); } catch (e) { console.error('tournament tick', e); } finally { running = false; }
  }, 2000);
}
