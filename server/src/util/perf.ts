export type Perf = 'bullet' | 'blitz' | 'rapid' | 'classical';
export const GAME_PERFS: Perf[] = ['bullet', 'blitz', 'rapid', 'classical'];
export const ALL_PERFS = [...GAME_PERFS, 'puzzle'];

/** Same idea as Lichess: estimated game duration = base + 40 * increment. */
export function perfOf(initialSec: number, incSec: number): Perf {
  const est = initialSec + 40 * incSec;
  if (est < 180) return 'bullet';
  if (est < 480) return 'blitz';
  if (est < 1500) return 'rapid';
  return 'classical';
}

export function validTimeControl(initial: number, inc: number) {
  return Number.isFinite(initial) && Number.isFinite(inc) && initial >= 15 && initial <= 180 * 60 && inc >= 0 && inc <= 180 && initial + inc > 0;
}
