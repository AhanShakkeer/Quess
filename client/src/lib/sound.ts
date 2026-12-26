let ctx: AudioContext | null = null;
let enabled = true;
export function setSoundEnabled(v: boolean) { enabled = v; }

function tone(freq: number, dur: number, type: OscillatorType = 'sine', vol = 0.15, delay = 0) {
  if (!enabled) return;
  try {
    ctx = ctx || new AudioContext();
    const t = ctx.currentTime + delay;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(ctx.destination);
    o.start(t);
    o.stop(t + dur);
  } catch { /* audio not available */ }
}

export const sound = {
  move: () => tone(520, 0.07, 'triangle', 0.12),
  capture: () => { tone(300, 0.09, 'square', 0.08); tone(220, 0.08, 'triangle', 0.1, 0.03); },
  check: () => { tone(880, 0.08, 'sawtooth', 0.06); tone(660, 0.1, 'sawtooth', 0.05, 0.08); },
  start: () => { tone(440, 0.1); tone(660, 0.12, 'sine', 0.15, 0.1); },
  end: () => { tone(660, 0.12); tone(440, 0.2, 'sine', 0.15, 0.12); },
  notify: () => { tone(740, 0.08); tone(988, 0.12, 'sine', 0.12, 0.09); },
  error: () => tone(160, 0.15, 'square', 0.06),
  success: () => { tone(523, 0.08); tone(659, 0.08, 'sine', 0.15, 0.08); tone(784, 0.15, 'sine', 0.15, 0.16); },
};

export function playMoveSound(san: string) {
  if (san.includes('+') || san.includes('#')) sound.check();
  else if (san.includes('x')) sound.capture();
  else sound.move();
}
