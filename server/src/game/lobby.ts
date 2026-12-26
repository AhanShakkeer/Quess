import { getIO } from '../realtime/presence.js';
import { newId } from '../util/ids.js';
import { perfOf, validTimeControl } from '../util/perf.js';
import { getRating } from './ratings.js';
import { createGame } from './manager.js';

export interface Seek {
  id: string;
  userId: string;
  username: string;
  rating: number;
  initialTime: number;
  increment: number;
  rated: boolean;
  color: 'white' | 'black' | 'random';
  perf: string;
  createdAt: number;
}

const seeks = new Map<string, Seek>();

export function listSeeks() {
  return [...seeks.values()].sort((a, b) => a.createdAt - b.createdAt);
}
function publish() {
  getIO().to('lobby').emit('lobby:seeks', listSeeks());
}

export function removeUserSeeks(userId: string) {
  let changed = false;
  for (const [id, s] of seeks) if (s.userId === userId) { seeks.delete(id); changed = true; }
  if (changed) publish();
}

async function startFromSeek(s: Seek, acceptorId: string) {
  seeks.delete(s.id);
  removeUserSeeks(s.userId);
  removeUserSeeks(acceptorId);
  let seekerWhite: boolean;
  if (s.color === 'white') seekerWhite = true;
  else if (s.color === 'black') seekerWhite = false;
  else seekerWhite = Math.random() < 0.5;
  await createGame({
    whiteId: seekerWhite ? s.userId : acceptorId,
    blackId: seekerWhite ? acceptorId : s.userId,
    initialTime: s.initialTime,
    increment: s.increment,
    rated: s.rated,
  });
  publish();
}

/**
 * Create a seek. If another player is already waiting with the same time control
 * (and a rating within 500 points), the two are paired immediately ("quick pairing").
 */
export async function createSeek(user: { id: string; username: string }, o: any) {
  const initialTime = Math.round(Number(o.initialTime));
  const increment = Math.round(Number(o.increment));
  if (!validTimeControl(initialTime, increment)) return { error: 'Invalid time control' };
  const rated = !!o.rated;
  const color = ['white', 'black'].includes(o.color) ? o.color : 'random';
  const perf = perfOf(initialTime, increment);
  const r = await getRating(user.id, perf);
  const rating = Math.round(r.rating);

  const match = listSeeks().find(
    (s) =>
      s.userId !== user.id && s.initialTime === initialTime && s.increment === increment && s.rated === rated &&
      Math.abs(s.rating - rating) <= 500 && (s.color === 'random' || color === 'random' || s.color !== color),
  );
  if (match) {
    await startFromSeek(match, user.id);
    return { matched: true };
  }
  const dup = listSeeks().find((s) => s.userId === user.id && s.initialTime === initialTime && s.increment === increment && s.rated === rated);
  if (dup) return { seekId: dup.id };
  const s: Seek = { id: newId(6), userId: user.id, username: user.username, rating, initialTime, increment, rated, color, perf, createdAt: Date.now() };
  seeks.set(s.id, s);
  publish();
  return { seekId: s.id };
}

export async function acceptSeek(user: { id: string }, seekId: string) {
  const s = seeks.get(seekId);
  if (!s) return { error: 'That seek is no longer available' };
  if (s.userId === user.id) return { error: 'You cannot accept your own seek' };
  await startFromSeek(s, user.id);
  return { ok: true };
}

export function cancelSeek(userId: string, seekId: string) {
  const s = seeks.get(seekId);
  if (s && s.userId === userId) {
    seeks.delete(seekId);
    publish();
  }
}
