/**
 * Stockfish 17.1 (lite, single-threaded WebAssembly) running in a Web Worker in the browser.
 * Analysis and computer games cost the server nothing.
 */
export interface EngineLine { multipv: number; depth: number; cp: number | null; mate: number | null; pv: string[] }
export interface SearchResult { bestmove: string; lines: EngineLine[] }

const ENGINE_URL = '/engine/stockfish-17.1-lite-single-03e3232.js';

/** Difficulty levels 1-8 (like Lichess): skill level, search depth and thinking time. */
export const AI_LEVELS = [
  { level: 1, skill: 0, depth: 1, ms: 50, elo: '~800' },
  { level: 2, skill: 2, depth: 2, ms: 100, elo: '~1000' },
  { level: 3, skill: 4, depth: 3, ms: 150, elo: '~1200' },
  { level: 4, skill: 7, depth: 5, ms: 250, elo: '~1450' },
  { level: 5, skill: 10, depth: 7, ms: 400, elo: '~1700' },
  { level: 6, skill: 13, depth: 10, ms: 600, elo: '~1950' },
  { level: 7, skill: 17, depth: 14, ms: 1000, elo: '~2250' },
  { level: 8, skill: 20, depth: 20, ms: 1600, elo: '~2600+' },
];

export class Engine {
  private worker: Worker;
  private ready: Promise<void>;
  private readyRes: (() => void) | null = null;
  private listener: ((l: string) => void) | null = null;
  private busy = false;
  private onStopped: (() => void) | null = null;
  private token = 0;

  constructor() {
    this.worker = new Worker(ENGINE_URL);
    this.ready = new Promise((r) => (this.readyRes = r));
    this.worker.onmessage = (e) => this.onLine(String(e.data));
    this.send('uci');
  }
  private send(cmd: string) { this.worker.postMessage(cmd); }
  private onLine(l: string) {
    if (l === 'uciok') this.send('isready');
    else if (l === 'readyok' && this.readyRes) { this.readyRes(); this.readyRes = null; }
    this.listener?.(l);
  }
  private stopCurrent(): Promise<void> {
    if (!this.busy) return Promise.resolve();
    return new Promise((res) => { this.onStopped = res; this.send('stop'); });
  }

  /** Runs a search. Returns null if a newer search replaced this one. */
  async search(fen: string, opts: { depth?: number; movetime?: number; multipv?: number; skill?: number }, onInfo?: (lines: EngineLine[]) => void): Promise<SearchResult | null> {
    const my = ++this.token;
    await this.ready;
    await this.stopCurrent();
    if (my !== this.token) return null;
    const whiteToMove = fen.split(' ')[1] !== 'b';
    return new Promise((resolve) => {
      const lines = new Map<number, EngineLine>();
      const sorted = () => [...lines.values()].sort((a, b) => a.multipv - b.multipv);
      this.busy = true;
      this.listener = (l) => {
        if (l.startsWith('info') && l.includes(' pv ')) {
          const t = l.split(' ');
          const get = (k: string) => { const i = t.indexOf(k); return i >= 0 ? t[i + 1] : undefined; };
          const mpv = Number(get('multipv') || 1);
          let cp: number | null = null, mate: number | null = null;
          const si = t.indexOf('score');
          if (si >= 0) {
            const v = Number(t[si + 2]);
            if (t[si + 1] === 'cp') cp = whiteToMove ? v : -v;
            else mate = whiteToMove ? v : -v;
          }
          lines.set(mpv, { multipv: mpv, depth: Number(get('depth') || 0), cp, mate, pv: t.slice(t.indexOf('pv') + 1) });
          if (my === this.token) onInfo?.(sorted());
        } else if (l.startsWith('bestmove')) {
          this.busy = false;
          this.listener = null;
          const done = this.onStopped;
          this.onStopped = null;
          resolve(my === this.token ? { bestmove: l.split(' ')[1], lines: sorted() } : null);
          done?.();
        }
      };
      this.send(`setoption name MultiPV value ${opts.multipv || 1}`);
      this.send(`setoption name Skill Level value ${opts.skill ?? 20}`);
      this.send(`position fen ${fen}`);
      const parts = ['go'];
      if (opts.depth) parts.push('depth', String(opts.depth));
      if (opts.movetime) parts.push('movetime', String(opts.movetime));
      if (!opts.depth && !opts.movetime) parts.push('depth', '16');
      this.send(parts.join(' '));
    });
  }

  async bestMove(fen: string, level: number): Promise<string | null> {
    const L = AI_LEVELS[Math.max(0, Math.min(7, level - 1))];
    const r = await this.search(fen, { depth: L.depth, movetime: L.ms, skill: L.skill });
    return r?.bestmove && r.bestmove !== '(none)' ? r.bestmove : null;
  }

  stop() { this.token++; if (this.busy) this.send('stop'); }
  destroy() { this.worker.terminate(); }
}

/** Winning chances in [-1, 1] from White's point of view (same formula as Lichess). */
export function winChances(cp: number | null, mate: number | null) {
  if (mate !== null) return mate > 0 ? 1 : -1;
  const c = Math.max(-1000, Math.min(1000, cp || 0));
  return 2 / (1 + Math.exp(-0.00368208 * c)) - 1;
}

export function formatEval(cp: number | null, mate: number | null) {
  if (mate !== null) return (mate > 0 ? '+' : '-') + 'M' + Math.abs(mate);
  if (cp === null) return '0.0';
  const v = cp / 100;
  return (v > 0 ? '+' : '') + v.toFixed(1);
}
