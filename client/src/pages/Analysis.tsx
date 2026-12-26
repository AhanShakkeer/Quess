import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { Chess } from 'chess.js';
import Board from '../components/Board';
import MoveList, { MoveNav, type Judgement } from '../components/MoveList';
import { Engine, formatEval, winChances, type EngineLine } from '../lib/engine';
import { api } from '../lib/api';
import { useToast } from '../lib/toast';
import { playMoveSound } from '../lib/sound';
import { ExplorerPanel } from './Explorer';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

function parseMoves(text: string, fen?: string | null): string[] {
  const c = fen ? new Chess(fen) : new Chess();
  try {
    c.loadPgn(text);
    return c.history();
  } catch {
    const out: string[] = [];
    const c2 = fen ? new Chess(fen) : new Chess();
    for (const tok of text.replace(/\{[^}]*\}/g, '').replace(/\d+\.(\.\.)?/g, ' ').split(/\s+/)) {
      if (!tok || /^(1-0|0-1|1\/2-1\/2|\*)$/.test(tok)) continue;
      try { out.push(c2.move(tok).san); } catch { break; }
    }
    return out;
  }
}

interface Review { evals: { cp: number | null; mate: number | null }[]; judgements: Judgement[]; accuracy: { white: number; black: number }; counts: Record<string, { inaccuracy: number; mistake: number; blunder: number }> }

export default function Analysis() {
  const { gameId } = useParams();
  const [params] = useSearchParams();
  const toast = useToast();
  const [initialFen, setInitialFen] = useState<string | null>(params.get('fen'));
  const [moves, setMoves] = useState<string[]>(() => (params.get('pgn') ? parseMoves(params.get('pgn')!, params.get('fen')) : []));
  const [ply, setPly] = useState(0);
  const [flip, setFlip] = useState(false);
  const [game, setGame] = useState<any>(null);
  const [engineOn, setEngineOn] = useState(true);
  const [lines, setLines] = useState<EngineLine[]>([]);
  const [review, setReview] = useState<Review | null>(null);
  const [reviewing, setReviewing] = useState<number | null>(null);
  const [tab, setTab] = useState<'moves' | 'explorer' | 'import'>('moves');
  const [importText, setImportText] = useState('');
  const [opening, setOpening] = useState<string | null>(null);
  const engineRef = useRef<Engine | null>(null);

  useEffect(() => {
    engineRef.current = new Engine();
    return () => engineRef.current?.destroy();
  }, []);

  useEffect(() => {
    if (!gameId) return;
    api(`/games/${gameId}`).then((g) => {
      setGame(g);
      setInitialFen(g.initialFen || null);
      setMoves(g.moves);
      setPly(0);
      setReview(null);
    }).catch((e) => toast.push({ text: e.message, kind: 'error' }));
  }, [gameId]);

  const { fens, last } = useMemo(() => {
    const c = initialFen ? new Chess(initialFen) : new Chess();
    const fens = [c.fen()];
    const last: ([string, string] | null)[] = [null];
    for (const m of moves) {
      try { const mv = c.move(m); fens.push(c.fen()); last.push([mv.from, mv.to]); } catch { break; }
    }
    return { fens, last };
  }, [moves, initialFen]);
  const fen = fens[Math.min(ply, fens.length - 1)];

  // Live engine analysis of the current position.
  useEffect(() => {
    setLines([]);
    if (!engineOn || reviewing !== null || !engineRef.current) return;
    const c = new Chess(fen);
    if (c.isGameOver()) return;
    engineRef.current.search(fen, { depth: 18, multipv: 3 }, (l) => setLines(l));
  }, [fen, engineOn, reviewing]);

  useEffect(() => {
    const t = setTimeout(() => api(`/openings/lookup?fen=${encodeURIComponent(fen)}`).then((o) => o && setOpening(`${o.eco} ${o.name}`)).catch(() => {}), 150);
    return () => clearTimeout(t);
  }, [fen]);

  const onMove = (from: string, to: string, promotion?: string) => {
    const c = new Chess(fen);
    let mv;
    try { mv = c.move({ from, to, promotion: promotion || 'q' }); } catch { return false; }
    playMoveSound(mv.san);
    if (moves[ply] === mv.san) { setPly(ply + 1); return true; }
    // A new move replaces everything after the current position.
    setMoves([...moves.slice(0, ply), mv.san]);
    setPly(ply + 1);
    setReview(null);
    return true;
  };

  const runReview = async () => {
    const eng = new Engine();
    const evals: { cp: number | null; mate: number | null }[] = [];
    setReviewing(0);
    for (let i = 0; i < fens.length; i++) {
      const c = new Chess(fens[i]);
      if (c.isCheckmate()) evals.push({ cp: null, mate: c.turn() === 'w' ? -0 - 1e-9 : 0 + 1e-9 });
      else if (c.isGameOver()) evals.push({ cp: 0, mate: null });
      else {
        const r = await eng.search(fens[i], { depth: 12 });
        const l = r?.lines[0];
        evals.push({ cp: l?.cp ?? 0, mate: l?.mate ?? null });
      }
      setReviewing(Math.round(((i + 1) / fens.length) * 100));
    }
    eng.destroy();
    // Checkmated side: represent as mate for the winner.
    for (const e of evals) if (e.mate !== null && Math.abs(e.mate) < 1) e.mate = e.mate > 0 ? 1 : -1;
    const startWhite = (initialFen || START).split(' ')[1] === 'w';
    const judgements: Judgement[] = [];
    const accs = { white: [] as number[], black: [] as number[] };
    const counts = { white: { inaccuracy: 0, mistake: 0, blunder: 0 }, black: { inaccuracy: 0, mistake: 0, blunder: 0 } };
    for (let i = 0; i < moves.length; i++) {
      const mover = (i % 2 === 0) === startWhite ? 'white' : 'black';
      const sign = mover === 'white' ? 1 : -1;
      const before = winChances(evals[i].cp, evals[i].mate) * sign;
      const after = winChances(evals[i + 1].cp, evals[i + 1].mate) * sign;
      const drop = before - after;
      const j: Judgement = drop >= 0.3 ? 'blunder' : drop >= 0.2 ? 'mistake' : drop >= 0.1 ? 'inaccuracy' : null;
      judgements.push(j);
      if (j) counts[mover][j]++;
      const winDiff = Math.max(0, (before - after) * 50);
      accs[mover].push(Math.max(0, Math.min(100, 103.1668 * Math.exp(-0.04354 * winDiff) - 3.1669)));
    }
    const avg = (a: number[]) => (a.length ? Math.round(a.reduce((s, x) => s + x, 0) / a.length) : 0);
    setReview({ evals, judgements, accuracy: { white: avg(accs.white), black: avg(accs.black) }, counts });
    setReviewing(null);
  };

  const top = lines[0];
  const evalCp = top ? top.cp : review?.evals[ply]?.cp ?? null;
  const evalMate = top ? top.mate : review?.evals[ply]?.mate ?? null;
  const wc = winChances(evalCp, evalMate);
  const bestArrow: [string, string, string?][] = engineOn && top?.pv[0] ? [[top.pv[0].slice(0, 2), top.pv[0].slice(2, 4), 'rgba(80,160,255,.8)']] : [];

  const pvToSan = (pv: string[]) => {
    const c = new Chess(fen);
    const out: string[] = [];
    for (const u of pv.slice(0, 10)) {
      try { out.push(c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }).san); } catch { break; }
    }
    return out;
  };
  const playLine = (pv: string[]) => {
    const sans = pvToSan(pv).slice(0, 1);
    if (!sans.length) return;
    setMoves([...moves.slice(0, ply), ...sans]);
    setPly(ply + 1);
    setReview(null);
  };

  const doImport = () => {
    const t = importText.trim();
    if (!t) return;
    try {
      if (/^([rnbqkpRNBQKP1-8]+\/){7}/.test(t)) {
        new Chess(t);
        setInitialFen(t); setMoves([]); setPly(0);
      } else {
        const fenHeader = t.match(/\[FEN "([^"]+)"\]/)?.[1] || null;
        const ms = parseMoves(t, fenHeader);
        if (!ms.length) throw new Error();
        setInitialFen(fenHeader); setMoves(ms); setPly(ms.length);
      }
      setReview(null);
      setTab('moves');
    } catch { toast.push({ text: 'Could not read that PGN/FEN.', kind: 'error' }); }
  };

  const pgnText = useMemo(() => {
    const c = initialFen ? new Chess(initialFen) : new Chess();
    for (const m of moves) c.move(m);
    return c.pgn();
  }, [moves, initialFen]);

  return (
    <div className="game-layout">
      <div className="board-col">
        {game && <div className="player-bar"><b>{(flip ? game.white?.username : game.black?.username) || (flip ? (game.aiColor === 'white' ? `Computer ${game.aiLevel}` : 'White') : (game.aiColor === 'black' ? `Computer ${game.aiLevel}` : 'Black'))}</b></div>}
        <div className="eval-row">
          {engineOn && (
            <div className="evalbar" title={formatEval(evalCp, evalMate)}>
              <div className="white-part" style={{ height: `${(flip ? 1 - (wc + 1) / 2 : (wc + 1) / 2) * 100}%` }} />
              <div className="lbl" style={{ [wc >= 0 !== flip ? 'bottom' : 'top']: 2, color: wc >= 0 !== flip ? '#222' : '#eee' } as any}>{formatEval(evalCp, evalMate).replace('+', '')}</div>
            </div>
          )}
          <div style={{ flex: 1, minWidth: 0 }}>
            <Board fen={fen} orientation={flip ? 'black' : 'white'} movable="both" onMove={onMove} lastMove={last[ply]} arrows={bestArrow} id="analysis" />
          </div>
        </div>
        {game && <div className="player-bar"><b>{(flip ? game.black?.username : game.white?.username) || (flip ? 'Black' : 'White')}</b></div>}
      </div>

      <aside className="side-col">
        <div className="card">
          <div className="row-between mb">
            <h2 style={{ margin: 0 }}>Analysis</h2>
            <label className="check" style={{ margin: 0 }}><input type="checkbox" checked={engineOn} onChange={(e) => setEngineOn(e.target.checked)} /> Stockfish 17</label>
          </div>
          {opening && <p className="dim" style={{ fontSize: '0.85rem', marginBottom: 8 }}>{'\u{1F4D6}'} {opening}</p>}
          {engineOn && (
            <div className="engine-lines mb">
              {lines.map((l) => (
                <div key={l.multipv} className="engine-line" onClick={() => playLine(l.pv)} title="Click to play this move">
                  <span className="ev">{formatEval(l.cp, l.mate)}</span>
                  <span className="pv">{pvToSan(l.pv).join(' ')}</span>
                </div>
              ))}
              {!lines.length && <small>{new Chess(fen).isGameOver() ? 'Game over' : 'Calculating...'}</small>}
              {top && <small>Depth {top.depth}</small>}
            </div>
          )}
          <div className="tabs">
            <button className={tab === 'moves' ? 'active' : ''} onClick={() => setTab('moves')}>Moves</button>
            <button className={tab === 'explorer' ? 'active' : ''} onClick={() => setTab('explorer')}>Explorer</button>
            <button className={tab === 'import' ? 'active' : ''} onClick={() => setTab('import')}>PGN / FEN</button>
          </div>
          {tab === 'moves' && (
            <>
              <MoveList moves={moves} ply={ply} onSelect={setPly} judgements={review?.judgements} />
              <div className="mt"><MoveNav ply={ply} max={fens.length - 1} onSelect={setPly} onFlip={() => setFlip(!flip)} /></div>
            </>
          )}
          {tab === 'explorer' && <ExplorerPanel fen={fen} onPlay={(san) => {
            const c = new Chess(fen);
            const mv = c.move(san);
            onMove(mv.from, mv.to, mv.promotion);
          }} />}
          {tab === 'import' && (
            <div className="stack">
              <div><label>Current FEN</label><input readOnly value={fen} onFocus={(e) => e.target.select()} /></div>
              <div><label>PGN</label><textarea readOnly rows={4} value={pgnText} onFocus={(e) => e.target.select()} /></div>
              <div><label>Paste a PGN or FEN to load it</label><textarea rows={4} value={importText} onChange={(e) => setImportText(e.target.value)} placeholder="1. e4 e5 2. Nf3 ..." /></div>
              <div className="row"><button className="btn btn-primary" onClick={doImport}>Load</button><button className="btn" onClick={() => { setInitialFen(null); setMoves([]); setPly(0); setReview(null); }}>Reset board</button></div>
            </div>
          )}
        </div>

        <div className="card">
          <div className="row-between mb">
            <h3 style={{ margin: 0 }}>Game review</h3>
            {moves.length > 0 && reviewing === null && <button className="btn btn-primary btn-sm" onClick={runReview}>{review ? 'Run again' : 'Request computer analysis'}</button>}
          </div>
          {reviewing !== null && <><div className="progress"><div style={{ width: `${reviewing}%` }} /></div><small>Analysing every move... {reviewing}%</small></>}
          {!review && reviewing === null && <p className="dim" style={{ fontSize: '0.9rem', margin: 0 }}>{moves.length ? 'Stockfish checks every move and marks inaccuracies (?!), mistakes (?) and blunders (??).' : 'Play some moves or import a game first.'}</p>}
          {review && (
            <>
              <EvalGraph evals={review.evals} ply={ply} onSelect={setPly} />
              <table className="table mt">
                <thead><tr><th></th><th>White</th><th>Black</th></tr></thead>
                <tbody>
                  <tr><td>Accuracy</td><td><b>{review.accuracy.white}%</b></td><td><b>{review.accuracy.black}%</b></td></tr>
                  <tr><td><span className="judg inaccuracy">?!</span> Inaccuracies</td><td>{review.counts.white.inaccuracy}</td><td>{review.counts.black.inaccuracy}</td></tr>
                  <tr><td><span className="judg mistake">?</span> Mistakes</td><td>{review.counts.white.mistake}</td><td>{review.counts.black.mistake}</td></tr>
                  <tr><td><span className="judg blunder">??</span> Blunders</td><td>{review.counts.white.blunder}</td><td>{review.counts.black.blunder}</td></tr>
                </tbody>
              </table>
            </>
          )}
        </div>
        {game && <p className="center"><Link to={`/game/${game.id}`}>{'\u2190'} Back to game</Link></p>}
      </aside>
    </div>
  );
}

function EvalGraph({ evals, ply, onSelect }: { evals: { cp: number | null; mate: number | null }[]; ply: number; onSelect: (p: number) => void }) {
  const W = 400, H = 110;
  const n = Math.max(1, evals.length - 1);
  const pts = evals.map((e, i) => [(i / n) * W, H / 2 - (winChances(e.cp, e.mate) * H) / 2]);
  const path = `M0,${H / 2} ` + pts.map(([x, y]) => `L${x.toFixed(1)},${y.toFixed(1)}`).join(' ') + ` L${W},${H / 2} Z`;
  return (
    <svg className="graph" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" onClick={(e) => {
      const r = (e.currentTarget as SVGElement).getBoundingClientRect();
      onSelect(Math.round(((e.clientX - r.left) / r.width) * n));
    }}>
      <rect x="0" y="0" width={W} height={H / 2} fill="rgba(0,0,0,.25)" />
      <path d={path} fill="rgba(240,240,240,.85)" />
      <line x1="0" x2={W} y1={H / 2} y2={H / 2} stroke="var(--border)" />
      <line x1={(ply / n) * W} x2={(ply / n) * W} y1="0" y2={H} stroke="var(--accent)" strokeWidth="2" />
    </svg>
  );
}
