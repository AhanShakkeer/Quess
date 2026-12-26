export const PERF_NAMES: Record<string, string> = { bullet: 'Bullet', blitz: 'Blitz', rapid: 'Rapid', classical: 'Classical', puzzle: 'Puzzles' };
export const PERF_ICONS: Record<string, string> = { bullet: '\u26A1', blitz: '\u{1F525}', rapid: '\u{1F407}', classical: '\u{1F3DB}', puzzle: '\u{1F9E9}' };

export function perfOf(initial: number, inc: number) {
  const est = initial + 40 * inc;
  if (est < 180) return 'bullet';
  if (est < 480) return 'blitz';
  if (est < 1500) return 'rapid';
  return 'classical';
}

export function tcLabel(initial: number, inc: number) {
  const m = initial / 60;
  const ms = m === 0.25 ? '\u00BC' : m === 0.5 ? '\u00BD' : m === 0.75 ? '\u00BE' : Number.isInteger(m) ? String(m) : m.toFixed(1);
  return `${ms}+${inc}`;
}

export function formatClock(ms: number) {
  ms = Math.max(0, ms);
  const totalSec = ms / 1000;
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = Math.floor(totalSec % 60);
  const pad = (n: number) => String(n).padStart(2, '0');
  if (h) return `${h}:${pad(m)}:${pad(s)}`;
  if (totalSec < 10) return `${pad(m)}:${pad(s)}.${Math.floor((ms % 1000) / 100)}`;
  return `${pad(m)}:${pad(s)}`;
}

export function timeAgo(d: string | Date) {
  const s = (Date.now() - new Date(d).getTime()) / 1000;
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  if (s < 86400 * 30) return `${Math.floor(s / 86400)} days ago`;
  return new Date(d).toLocaleDateString();
}

export const END_REASONS: Record<string, string> = {
  mate: 'Checkmate', resign: 'Resignation', timeout: 'Time out', stalemate: 'Stalemate', insufficient: 'Insufficient material',
  repetition: 'Threefold repetition', fiftyMoves: '50-move rule', agreement: 'Draw by agreement', aborted: 'Game aborted',
  noStart: 'Player did not move', timeoutVsInsufficient: 'Time out vs insufficient material', draw: 'Draw',
};

export function resultText(winner: string | null, status: string) {
  if (status === 'aborted') return 'Aborted';
  if (winner === 'white') return '1-0';
  if (winner === 'black') return '0-1';
  return '\u00BD-\u00BD';
}

export const TIME_CONTROLS: [number, number][] = [
  [60, 0], [120, 1], [180, 0], [180, 2], [300, 0], [300, 3], [600, 0], [600, 5], [900, 10], [1800, 0], [1800, 20],
];
