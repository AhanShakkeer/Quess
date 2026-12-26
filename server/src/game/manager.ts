import { Chess } from 'chess.js';
import { prisma } from '../db.js';
import { newId } from '../util/ids.js';
import { perfOf } from '../util/perf.js';
import { detectOpening, fenKey } from '../util/openings.js';
import { getIO, emitToUser } from '../realtime/presence.js';
import { applyGameRatings, applyCasualStats, getRating } from './ratings.js';

type Color = 'w' | 'b';
const FIRST_MOVE_MS = 30_000;
const KEEP_FINISHED_MS = 15 * 60_000;

interface PlayerInfo { id: string; username: string; rating: number; provisional: boolean }

export interface LiveGame {
  id: string;
  white: PlayerInfo;
  black: PlayerInfo;
  chess: Chess;
  initialFen: string | null;
  sans: string[];
  ucis: string[];
  initialMs: number;
  incMs: number;
  clocks: { w: number; b: number };
  lastMoveAt: number;
  rated: boolean;
  perf: string;
  tournamentId: string | null;
  tournamentSystem: string | null;
  swissRound: number | null;
  status: string;
  winner: 'white' | 'black' | null;
  endReason: string | null;
  drawOffer: Color | null;
  rematch: { w: boolean; b: boolean };
  rematchGameId: string | null;
  berserk: { w: boolean; b: boolean };
  ratingDiff: { w: number | null; b: number | null };
  timer: NodeJS.Timeout | null;
  createdAt: number;
}

const games = new Map<string, LiveGame>();
const endHooks: Array<(g: LiveGame) => void | Promise<void>> = [];
export function onGameEnd(fn: (g: LiveGame) => void | Promise<void>) { endHooks.push(fn); }

export function getLive(id: string) { return games.get(id); }
export function liveGames() { return [...games.values()].filter((g) => g.status === 'started'); }
export function userInLiveGame(userId: string, tournamentId?: string) {
  for (const g of games.values()) {
    if (g.status !== 'started') continue;
    if (tournamentId && g.tournamentId !== tournamentId) continue;
    if (g.white.id === userId || g.black.id === userId) return g;
  }
  return null;
}

async function playerInfo(userId: string, perf: string): Promise<PlayerInfo> {
  const [u, r] = await Promise.all([prisma.user.findUniqueOrThrow({ where: { id: userId } }), getRating(userId, perf)]);
  return { id: u.id, username: u.username, rating: Math.round(r.rating), provisional: r.rd > 110 };
}

export interface CreateGameOpts {
  whiteId: string;
  blackId: string;
  initialTime: number;
  increment: number;
  rated: boolean;
  tournamentId?: string | null;
  tournamentSystem?: string | null;
  swissRound?: number | null;
}

export async function createGame(o: CreateGameOpts): Promise<LiveGame> {
  const perf = perfOf(o.initialTime, o.increment);
  const [white, black] = await Promise.all([playerInfo(o.whiteId, perf), playerInfo(o.blackId, perf)]);
  const id = newId(8);
  const chess = new Chess();
  const g: LiveGame = {
    id, white, black, chess, initialFen: null, sans: [], ucis: [],
    initialMs: o.initialTime * 1000, incMs: o.increment * 1000,
    clocks: { w: o.initialTime * 1000, b: o.initialTime * 1000 },
    lastMoveAt: Date.now(), rated: o.rated, perf,
    tournamentId: o.tournamentId || null, tournamentSystem: o.tournamentSystem || null, swissRound: o.swissRound ?? null,
    status: 'started', winner: null, endReason: null, drawOffer: null,
    rematch: { w: false, b: false }, rematchGameId: null, berserk: { w: false, b: false },
    ratingDiff: { w: null, b: null }, timer: null, createdAt: Date.now(),
  };
  await prisma.game.create({
    data: {
      id, whiteId: white.id, blackId: black.id, rated: o.rated, perf, initialTime: o.initialTime, increment: o.increment,
      fen: chess.fen(), status: 'started', whiteRating: white.rating, blackRating: black.rating,
      whiteClock: g.clocks.w, blackClock: g.clocks.b, lastMoveAt: new Date(g.lastMoveAt),
      tournamentId: g.tournamentId, swissRound: g.swissRound,
    },
  });
  games.set(id, g);
  schedule(g);
  emitToUser(white.id, 'game:start', { gameId: id, tournamentId: g.tournamentId });
  emitToUser(black.id, 'game:start', { gameId: id, tournamentId: g.tournamentId });
  return g;
}

/** Remaining clock times right now (the side to move is ticking). */
function currentClocks(g: LiveGame) {
  const c = { ...g.clocks };
  if (g.status === 'started' && g.sans.length >= 2) {
    const t = g.chess.turn();
    c[t] = Math.max(0, c[t] - (Date.now() - g.lastMoveAt));
  }
  return c;
}

export function gameState(g: LiveGame) {
  const clocks = currentClocks(g);
  return {
    id: g.id,
    live: true,
    white: g.white,
    black: g.black,
    fen: g.chess.fen(),
    initialFen: g.initialFen,
    moves: g.sans,
    uciMoves: g.ucis,
    turn: g.chess.turn() === 'w' ? 'white' : 'black',
    clocks: { white: clocks.w, black: clocks.b },
    clockRunning: g.status === 'started' && g.sans.length >= 2,
    firstMoveDeadline: g.status === 'started' && g.sans.length < 2 ? g.lastMoveAt + FIRST_MOVE_MS : null,
    status: g.status,
    winner: g.winner,
    endReason: g.endReason,
    rated: g.rated,
    perf: g.perf,
    initialTime: g.initialMs / 1000,
    increment: g.incMs / 1000,
    drawOffer: g.drawOffer ? (g.drawOffer === 'w' ? 'white' : 'black') : null,
    rematchOffer: g.rematch.w ? 'white' : g.rematch.b ? 'black' : null,
    rematchGameId: g.rematchGameId,
    berserk: { white: g.berserk.w, black: g.berserk.b },
    ratingDiff: { white: g.ratingDiff.w, black: g.ratingDiff.b },
    tournamentId: g.tournamentId,
    tournamentSystem: g.tournamentSystem,
    check: g.chess.inCheck(),
    serverNow: Date.now(),
  };
}

function broadcast(g: LiveGame, event = 'game:state') {
  getIO().to(`game:${g.id}`).emit(event, gameState(g));
}

function schedule(g: LiveGame) {
  if (g.timer) clearTimeout(g.timer);
  g.timer = null;
  if (g.status !== 'started') return;
  const turn = g.chess.turn();
  if (g.sans.length < 2) {
    const ms = g.lastMoveAt + FIRST_MOVE_MS - Date.now();
    g.timer = setTimeout(() => {
      if (g.status !== 'started' || g.sans.length >= 2) return;
      // In tournaments, failing to make the first move loses the game; otherwise the game is aborted.
      if (g.tournamentId) void endGame(g, turn === 'w' ? 'black' : 'white', 'noStart');
      else void endGame(g, null, 'aborted');
    }, Math.max(0, ms) + 50);
  } else {
    const ms = g.clocks[turn] - (Date.now() - g.lastMoveAt);
    g.timer = setTimeout(() => checkFlag(g), Math.max(0, ms) + 30);
  }
}

/** True if the given side cannot possibly checkmate (lone king, or king + one minor piece). */
function cannotMate(chess: Chess, color: Color) {
  const pieces = chess.board().flat().filter((p) => p && p.color === color).map((p) => p!.type);
  const others = pieces.filter((t) => t !== 'k');
  return others.length === 0 || (others.length === 1 && (others[0] === 'n' || others[0] === 'b'));
}

function checkFlag(g: LiveGame) {
  if (g.status !== 'started') return;
  const c = currentClocks(g);
  const turn = g.chess.turn();
  if (c[turn] > 0) return schedule(g);
  g.clocks[turn] = 0;
  const opp: Color = turn === 'w' ? 'b' : 'w';
  if (cannotMate(g.chess, opp)) void endGame(g, null, 'timeoutVsInsufficient');
  else void endGame(g, opp === 'w' ? 'white' : 'black', 'timeout');
}

function colorOf(g: LiveGame, userId: string): Color | null {
  if (g.white.id === userId) return 'w';
  if (g.black.id === userId) return 'b';
  return null;
}

export async function makeMove(gameId: string, userId: string, uci: string): Promise<{ ok: boolean; error?: string }> {
  const g = games.get(gameId);
  if (!g || g.status !== 'started') return { ok: false, error: 'Game is not running' };
  const color = colorOf(g, userId);
  if (!color) return { ok: false, error: 'You are not playing this game' };
  if (g.chess.turn() !== color) return { ok: false, error: 'Not your turn' };
  const now = Date.now();
  const ply = g.sans.length;
  if (ply >= 2) {
    g.clocks[color] -= now - g.lastMoveAt;
    if (g.clocks[color] <= 0) {
      g.clocks[color] = 0;
      checkFlag(g);
      return { ok: false, error: 'Out of time' };
    }
  }
  let move;
  try {
    move = g.chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] || 'q' });
  } catch {
    move = null;
  }
  if (!move) return { ok: false, error: 'Illegal move' };
  if (ply >= 2 && !g.berserk[color]) g.clocks[color] += g.incMs;
  g.lastMoveAt = now;
  g.sans.push(move.san);
  g.ucis.push(move.from + move.to + (move.promotion || ''));
  if (g.drawOffer && g.drawOffer !== color) g.drawOffer = null;

  if (g.chess.isCheckmate()) await endGame(g, color === 'w' ? 'white' : 'black', 'mate');
  else if (g.chess.isStalemate()) await endGame(g, null, 'stalemate');
  else if (g.chess.isInsufficientMaterial()) await endGame(g, null, 'insufficient');
  else if (g.chess.isThreefoldRepetition()) await endGame(g, null, 'repetition');
  else if (g.chess.isDraw()) await endGame(g, null, 'fiftyMoves');
  else {
    schedule(g);
    broadcast(g, 'game:move');
    void prisma.game
      .update({
        where: { id: g.id },
        data: { fen: g.chess.fen(), moves: g.sans.join(' '), whiteClock: g.clocks.w, blackClock: g.clocks.b, lastMoveAt: new Date(now) },
      })
      .catch((e) => console.error('persist move', e));
  }
  return { ok: true };
}

export async function endGame(g: LiveGame, winner: 'white' | 'black' | null, reason: string) {
  if (g.status !== 'started') return;
  if (g.timer) clearTimeout(g.timer);
  g.timer = null;
  const aborted = reason === 'aborted';
  const statusMap: Record<string, string> = {
    mate: 'mate', resign: 'resign', timeout: 'timeout', aborted: 'aborted', stalemate: 'stalemate', noStart: 'noStart',
  };
  g.status = statusMap[reason] || 'draw';
  g.winner = winner;
  g.endReason = reason;
  g.drawOffer = null;
  // freeze clocks
  if (g.sans.length >= 2 && reason !== 'timeout') {
    const t = g.chess.turn();
    g.clocks[t] = Math.max(0, g.clocks[t] - (Date.now() - g.lastMoveAt));
  }
  const whiteScore = winner === 'white' ? 1 : winner === 'black' ? 0 : 0.5;
  const countable = !aborted && (g.sans.length >= 2 || reason === 'noStart');
  try {
    if (countable && g.rated) {
      const d = await applyGameRatings(g.white.id, g.black.id, g.perf, whiteScore);
      g.ratingDiff = { w: d.whiteDiff, b: d.blackDiff };
    } else if (countable) {
      await applyCasualStats(g.white.id, g.black.id, g.perf, whiteScore);
    }
  } catch (e) {
    console.error('rating update failed', e);
  }
  const opening = detectOpening(g.sans, g.initialFen);
  await prisma.game
    .update({
      where: { id: g.id },
      data: {
        fen: g.chess.fen(), moves: g.sans.join(' '), status: g.status, winner, endReason: reason,
        whiteRatingDiff: g.ratingDiff.w, blackRatingDiff: g.ratingDiff.b, whiteClock: g.clocks.w, blackClock: g.clocks.b,
        whiteBerserk: g.berserk.w, blackBerserk: g.berserk.b, endedAt: new Date(),
        opening: opening ? `${opening.eco} ${opening.name}` : null,
      },
    })
    .catch((e) => console.error('persist end', e));
  if (countable && !g.initialFen && g.sans.length >= 4) void recordExplorer(g.sans, whiteScore);
  broadcast(g, 'game:end');
  for (const h of endHooks) {
    try { await h(g); } catch (e) { console.error('end hook', e); }
  }
  setTimeout(() => { if (games.get(g.id) === g) games.delete(g.id); }, KEEP_FINISHED_MS);
}

/** Adds the first 20 moves of a finished QUESS game to the opening explorer. */
async function recordExplorer(sans: string[], whiteScore: number) {
  const c = new Chess();
  const field = whiteScore === 1 ? 'white' : whiteScore === 0 ? 'black' : 'draws';
  for (const san of sans.slice(0, 20)) {
    const key = fenKey(c.fen());
    let m;
    try { m = c.move(san); } catch { return; }
    const uci = m.from + m.to + (m.promotion || '');
    await prisma.explorerMove
      .upsert({
        where: { fen_uci: { fen: key, uci } },
        update: { [field]: { increment: 1 } },
        create: { fen: key, uci, san: m.san, [field]: 1 },
      })
      .catch(() => {});
  }
}

export async function resign(gameId: string, userId: string) {
  const g = games.get(gameId);
  if (!g || g.status !== 'started') return;
  const color = colorOf(g, userId);
  if (!color) return;
  if (g.sans.length < 2 && !g.tournamentId) return endGame(g, null, 'aborted');
  return endGame(g, color === 'w' ? 'black' : 'white', 'resign');
}

export async function abort(gameId: string, userId: string) {
  const g = games.get(gameId);
  if (!g || g.status !== 'started' || !colorOf(g, userId)) return;
  if (g.sans.length >= 2 || g.tournamentId) return;
  return endGame(g, null, 'aborted');
}

export async function offerDraw(gameId: string, userId: string) {
  const g = games.get(gameId);
  if (!g || g.status !== 'started') return;
  const color = colorOf(g, userId);
  if (!color || g.sans.length < 2) return;
  if (g.drawOffer && g.drawOffer !== color) return endGame(g, null, 'agreement');
  g.drawOffer = color;
  broadcast(g);
}

export function declineDraw(gameId: string, userId: string) {
  const g = games.get(gameId);
  if (!g || g.status !== 'started') return;
  const color = colorOf(g, userId);
  if (!color || !g.drawOffer || g.drawOffer === color) return;
  g.drawOffer = null;
  broadcast(g);
}

export function berserk(gameId: string, userId: string) {
  const g = games.get(gameId);
  if (!g || g.status !== 'started' || g.tournamentSystem !== 'arena') return;
  const color = colorOf(g, userId);
  if (!color || g.berserk[color]) return;
  const myMoves = color === 'w' ? Math.ceil(g.sans.length / 2) : Math.floor(g.sans.length / 2);
  if (myMoves > 0) return;
  g.berserk[color] = true;
  g.clocks[color] = Math.round(g.initialMs / 2);
  broadcast(g);
}

export async function offerRematch(gameId: string, userId: string) {
  const g = games.get(gameId);
  if (!g || g.status === 'started' || g.tournamentId || g.rematchGameId) return;
  const color = colorOf(g, userId);
  if (!color) return;
  const other: Color = color === 'w' ? 'b' : 'w';
  if (g.rematch[other]) {
    const ng = await createGame({
      whiteId: g.black.id, blackId: g.white.id, initialTime: g.initialMs / 1000, increment: g.incMs / 1000, rated: g.rated,
    });
    g.rematchGameId = ng.id;
    getIO().to(`game:${g.id}`).emit('game:rematch', { gameId: ng.id });
  } else {
    g.rematch[color] = true;
  }
  broadcast(g);
}

export function declineRematch(gameId: string, userId: string) {
  const g = games.get(gameId);
  if (!g || !colorOf(g, userId)) return;
  g.rematch = { w: false, b: false };
  broadcast(g);
}

/** After a server restart, reload unfinished games from the database so nothing is lost. */
export async function restoreLiveGames() {
  const rows = await prisma.game.findMany({
    where: { status: 'started', aiLevel: null },
    include: { white: true, black: true, tournament: true },
  });
  for (const r of rows) {
    if (!r.white || !r.black) continue;
    const chess = r.initialFen ? new Chess(r.initialFen) : new Chess();
    const sans = r.moves ? r.moves.split(' ') : [];
    const ucis: string[] = [];
    for (const s of sans) {
      const m = chess.move(s);
      ucis.push(m.from + m.to + (m.promotion || ''));
    }
    const g: LiveGame = {
      id: r.id,
      white: { id: r.white.id, username: r.white.username, rating: r.whiteRating || 1500, provisional: false },
      black: { id: r.black.id, username: r.black.username, rating: r.blackRating || 1500, provisional: false },
      chess, initialFen: r.initialFen, sans, ucis,
      initialMs: r.initialTime * 1000, incMs: r.increment * 1000,
      clocks: { w: r.whiteClock ?? r.initialTime * 1000, b: r.blackClock ?? r.initialTime * 1000 },
      lastMoveAt: sans.length < 2 ? Date.now() : r.lastMoveAt?.getTime() || Date.now(),
      rated: r.rated, perf: r.perf, tournamentId: r.tournamentId, tournamentSystem: r.tournament?.system || null,
      swissRound: r.swissRound, status: 'started', winner: null, endReason: null, drawOffer: null,
      rematch: { w: false, b: false }, rematchGameId: null, berserk: { w: r.whiteBerserk, b: r.blackBerserk },
      ratingDiff: { w: null, b: null }, timer: null, createdAt: r.createdAt.getTime(),
    };
    games.set(g.id, g);
    schedule(g);
  }
  if (rows.length) console.log(`[QUESS] restored ${rows.length} live game(s)`);
}
