import { useEffect, useState } from 'react';
import { formatClock } from '../lib/format';

/** Shows a clock that ticks locally between server updates. */
export default function Clock({ ms, running, syncedAt }: { ms: number; running: boolean; syncedAt: number }) {
  const [, setTick] = useState(0);
  useEffect(() => {
    if (!running) return;
    const t = setInterval(() => setTick((x) => x + 1), 100);
    return () => clearInterval(t);
  }, [running]);
  const left = running ? Math.max(0, ms - (Date.now() - syncedAt)) : ms;
  return <div className={`clock ${running ? 'running' : ''} ${running && left < 10000 ? 'low' : ''}`}>{formatClock(left)}</div>;
}
