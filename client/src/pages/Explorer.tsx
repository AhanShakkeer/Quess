import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Chess } from 'chess.js';
import Board from '../components/Board';
import MoveList, { MoveNav } from '../components/MoveList';
import { api } from '../lib/api';
import { playMoveSound } from '../lib/sound';

interface ExMove { uci: string; san: string; white: number; draws: number; black: number }

/** Move statistics for a position, from Lichess master-level games (CC0) or games played on QUESS. */
export function ExplorerPanel({ fen, onPlay }: { fen: string; onPlay: (san: string) => void }) {
  const [source, setSource] = useState<'lichess' | 'quess'>('lichess');
  const [data, setData] = useState<{ opening: { eco: string; name: string } | null; moves: ExMove[] } | null>(null);
  useEffect(() => {
    let off = false;
    api(`/explorer?fen=${encodeURIComponent(fen)}&source=${source}`).then((d) => !off && setData(d)).catch(() => {});
    return () => { off = true; };
  }, [fen, source]);
  const total = data?.moves.reduce((s, m) => s + m.white + m.draws + m.black, 0) || 0;
  return (
    <div>
      <div className="segmented mb">
        <button className={source === 'lichess' ? 'active' : ''} onClick={() => setSource('lichess')}>Strong players</button>
        <button className={source === 'quess' ? 'active' : ''} onClick={() => setSource('quess')}>QUESS games</button>
      </div>
      {data?.opening && <p style={{ margin: '0 0 8px' }}><b>{data.opening.eco}</b> {data.opening.name}</p>}
      {data && !data.moves.length && <p className="dim">No games found from this position.</p>}
      {data && data.moves.length > 0 && (
        <div>
          <div className="explorer-row dim" style={{ cursor: 'default', fontSize: '0.75rem' }}><span>Move</span><span>Games</span><span>White / Draw / Black</span></div>
          {data.moves.slice(0, 14).map((m) => {
            const n = m.white + m.draws + m.black;
            const pct = (x: number) => (n ? (x / n) * 100 : 0);
            return (
              <div key={m.uci} className="explorer-row" onClick={() => onPlay(m.san)}>
                <b>{m.san}</b>
                <span>{n.toLocaleString()} <small>{total ? Math.round((n / total) * 100) : 0}%</small></span>
                <div className="wdl">
                  <div className="w" style={{ width: `${pct(m.white)}%` }}>{pct(m.white) >= 12 ? `${Math.round(pct(m.white))}%` : ''}</div>
                  <div className="d" style={{ width: `${pct(m.draws)}%` }}>{pct(m.draws) >= 12 ? `${Math.round(pct(m.draws))}%` : ''}</div>
                  <div className="b" style={{ width: `${pct(m.black)}%` }}>{pct(m.black) >= 12 ? `${Math.round(pct(m.black))}%` : ''}</div>
                </div>
              </div>
            );
          })}
        </div>
      )}
      {!data && <div className="spinner" />}
    </div>
  );
}

export default function Explorer() {
  const [moves, setMoves] = useState<string[]>([]);
  const [ply, setPly] = useState(0);
  const [flip, setFlip] = useState(false);
  const { fens, last } = useMemo(() => {
    const c = new Chess();
    const fens = [c.fen()];
    const last: ([string, string] | null)[] = [null];
    for (const m of moves) { const mv = c.move(m); fens.push(c.fen()); last.push([mv.from, mv.to]); }
    return { fens, last };
  }, [moves]);
  const fen = fens[ply];
  const play = (san: string) => {
    const c = new Chess(fen);
    try {
      const mv = c.move(san);
      playMoveSound(mv.san);
      if (moves[ply] === mv.san) setPly(ply + 1);
      else { setMoves([...moves.slice(0, ply), mv.san]); setPly(ply + 1); }
      return true;
    } catch { return false; }
  };
  return (
    <div className="game-layout">
      <div className="board-col">
        <Board fen={fen} orientation={flip ? 'black' : 'white'} movable="both" lastMove={last[ply]} id="explorer"
          onMove={(from, to, promotion) => {
            try { const mv = new Chess(fen).move({ from, to, promotion: promotion || 'q' }); return play(mv.san); } catch { return false; }
          }} />
      </div>
      <aside className="side-col">
        <div className="card">
          <h2 style={{ marginTop: 0 }}>Opening explorer</h2>
          <ExplorerPanel fen={fen} onPlay={play} />
        </div>
        <div className="card">
          <MoveList moves={moves} ply={ply} onSelect={setPly} />
          <div className="mt"><MoveNav ply={ply} max={fens.length - 1} onSelect={setPly} onFlip={() => setFlip(!flip)} /></div>
          <div className="row mt">
            <button className="btn btn-sm" onClick={() => { setMoves([]); setPly(0); }}>Reset</button>
            <Link className="btn btn-sm" to={`/analysis?pgn=${encodeURIComponent(moves.slice(0, ply).join(' '))}`}>Analyse this position</Link>
          </div>
        </div>
      </aside>
    </div>
  );
}
