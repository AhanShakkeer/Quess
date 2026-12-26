import { useEffect, useRef } from 'react';

export type Judgement = 'blunder' | 'mistake' | 'inaccuracy' | null;
const SYM: Record<string, string> = { blunder: '??', mistake: '?', inaccuracy: '?!' };

export default function MoveList({ moves, ply, onSelect, judgements }: { moves: string[]; ply: number; onSelect: (ply: number) => void; judgements?: Judgement[] }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current?.querySelector('.cur') as HTMLElement | null;
    if (el && ref.current) ref.current.scrollTop = el.offsetTop - ref.current.clientHeight / 2;
  }, [ply, moves.length]);
  const rows: JSX.Element[] = [];
  for (let i = 0; i < moves.length; i += 2) {
    rows.push(
      <div key={i} style={{ display: 'contents' }}>
        <div className="mn">{i / 2 + 1}</div>
        {[i, i + 1].map((k) =>
          k < moves.length ? (
            <div key={k} className={`mv ${ply === k + 1 ? 'cur' : ''}`} onClick={() => onSelect(k + 1)}>
              {moves[k]}
              {judgements?.[k] && <span className={`judg ${judgements[k]}`}>{SYM[judgements[k]!]}</span>}
            </div>
          ) : <div key={k} />,
        )}
      </div>,
    );
  }
  return (
    <div className="moves" ref={ref}>
      {rows.length ? rows : <div className="empty" style={{ gridColumn: '1 / -1' }}>No moves yet</div>}
    </div>
  );
}

export function MoveNav({ ply, max, onSelect, onFlip }: { ply: number; max: number; onSelect: (p: number) => void; onFlip?: () => void }) {
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.tagName === 'INPUT' || (e.target as HTMLElement)?.tagName === 'TEXTAREA') return;
      if (e.key === 'ArrowLeft') onSelect(Math.max(0, ply - 1));
      else if (e.key === 'ArrowRight') onSelect(Math.min(max, ply + 1));
      else if (e.key === 'ArrowUp') onSelect(0);
      else if (e.key === 'ArrowDown') onSelect(max);
      else if (e.key === 'f' && onFlip) onFlip();
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [ply, max, onSelect, onFlip]);
  return (
    <div className="nav-buttons">
      <button className="btn" aria-label="First move" onClick={() => onSelect(0)}>{'\u23EE'}</button>
      <button className="btn" aria-label="Previous move" onClick={() => onSelect(Math.max(0, ply - 1))}>{'\u25C0'}</button>
      <button className="btn" aria-label="Next move" onClick={() => onSelect(Math.min(max, ply + 1))}>{'\u25B6'}</button>
      <button className="btn" aria-label="Last move" onClick={() => onSelect(max)}>{'\u23ED'}</button>
      {onFlip && <button className="btn" aria-label="Flip board" title="Flip board (f)" onClick={onFlip}>{'\u21C5'}</button>}
    </div>
  );
}
