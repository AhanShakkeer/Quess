import { perfOf, PERF_NAMES } from '../lib/format';

const MINUTES = [0.25, 0.5, 0.75, 1, 1.5, 2, 3, 4, 5, 6, 7, 8, 10, 12, 15, 20, 25, 30, 40, 45, 60, 90, 120, 180];
const INCS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 10, 12, 15, 20, 25, 30, 40, 45, 60, 90, 120, 180];

export default function TimeControlPicker({ initial, inc, onChange }: { initial: number; inc: number; onChange: (initial: number, inc: number) => void }) {
  const mIdx = Math.max(0, MINUTES.indexOf(initial / 60));
  const iIdx = Math.max(0, INCS.indexOf(inc));
  return (
    <div>
      <div className="field">
        <label>Minutes per side: <b style={{ color: 'var(--text)' }}>{MINUTES[mIdx]}</b></label>
        <input type="range" min={0} max={MINUTES.length - 1} value={mIdx} onChange={(e) => onChange(Math.round(MINUTES[+e.target.value] * 60), inc)} />
      </div>
      <div className="field">
        <label>Increment in seconds: <b style={{ color: 'var(--text)' }}>{inc}</b></label>
        <input type="range" min={0} max={INCS.length - 1} value={iIdx} onChange={(e) => onChange(initial, INCS[+e.target.value])} />
      </div>
      <p className="dim" style={{ fontSize: '0.85rem' }}>Category: <b>{PERF_NAMES[perfOf(initial, inc)]}</b></p>
    </div>
  );
}
