import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { Chess } from 'chess.js';

const dataDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '../../data');
interface Opening { eco: string; name: string; pgn: string; epd: string; uci: string }
const openings: Opening[] = JSON.parse(fs.readFileSync(path.join(dataDir, 'openings.json'), 'utf8'));
const byEpd = new Map<string, Opening>();
for (const o of openings) if (!byEpd.has(o.epd) || o.pgn.length < byEpd.get(o.epd)!.pgn.length) byEpd.set(o.epd, o);

/** Lichess database sample: positionKey -> [uci, san, whiteWins, draws, blackWins][] */
export const lichessExplorer: Record<string, [string, string, number, number, number][]> = JSON.parse(
  fs.readFileSync(path.join(dataDir, 'explorer.json'), 'utf8'),
);

export const fenKey = (fen: string) => fen.split(' ').slice(0, 4).join(' ');

export function openingByFen(fen: string) {
  const o = byEpd.get(fenKey(fen));
  return o ? { eco: o.eco, name: o.name } : null;
}

/** Find the deepest named opening reached in a list of SAN moves. */
export function detectOpening(sans: string[], initialFen?: string | null) {
  if (initialFen) return null;
  const c = new Chess();
  let found: { eco: string; name: string } | null = null;
  for (let i = 0; i < Math.min(sans.length, 30); i++) {
    try { c.move(sans[i]); } catch { break; }
    const o = openingByFen(c.fen());
    if (o) found = o;
  }
  return found;
}
