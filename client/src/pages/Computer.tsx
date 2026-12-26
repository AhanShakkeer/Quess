import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Chess } from 'chess.js';
import Board from '../components/Board';
import MoveList, { MoveNav } from '../components/MoveList';
import { Engine, AI_LEVELS } from '../lib/engine';
import { useAuth } from '../lib/auth';
import { api } from '../lib/api';
import { playMoveSound, sound } from '../lib/sound';
import { formatClock, END_REASONS, resultText } from '../lib/format';
import { usePositions } from './Game';

interface Setup { level: number; color: 'white' | 'black' | 'random'; minutes: number; inc: number; fen?: string }

export default function Computer() {
  const [params] = useSearchParams();
  const preset = params.get('fen');
  const [setup, setSetup] = useState<Setup | null>(
    preset ? { level: Number(params.get('level')) || 3, color: (params.get('color') as any) || 'white', minutes: 0, inc: 0, fen: preset } : null,
  );
  if (!setup) return <SetupScreen onStart={setSetup} />;
  return <ComputerGame setup={setup} key={JSON.stringify(setup)} onNew={() => setSetup(null)} goal={params.get('goal')} />;
}

function SetupScreen({ onStart }: { onStart: (s: Setup) => void }) {
  const [level, setLevel] = useState(3);
  const [color, setColor] = useState<'white' | 'black' | 'random'>('random');
  const [minutes, setMinutes] = useState(0);
  const [inc, setInc] = useState(0);
  const [fen, setFen] = useState('');
  return (
    <div className="card glow" style={{ maxWidth: 620, margin: '10px auto' }}>
      <h1>Play the computer</h1>
      <p className="dim">Stockfish 17 runs right in your browser. Choose a level - 1 is a beginner, 8 is a grandmaster-strength engine.</p>
      <div className="field">
        <label>Strength</label>
        <div className="segmented">
          {AI_LEVELS.map((l) => <button key={l.level} className={level === l.level ? 'active' : ''} onClick={() => setLevel(l.level)} title={`About ${l.elo}`}>{l.level}</button>)}
        </div>
        <small> Level {level} plays at about {AI_LEVELS[level - 1].elo}</small>
      </div>
      <div className="field">
        <label>Your colour</label>
        <div className="segmented">{(['white', 'random', 'black'] as const).map((c) => <button key={c} className={color === c ? 'active' : ''} onClick={() => setColor(c)}>{c[0].toUpperCase() + c.slice(1)}</button>)}</div>
      </div>
      <div className="field">
        <label>Time control</label>
        <div className="segmented">
          {[[0, 0, 'Unlimited'], [3, 2, '3+2'], [5, 0, '5+0'], [10, 0, '10+0'], [15, 10, '15+10'], [30, 0, '30+0']].map(([m, i, l]) => (
            <button key={l as string} className={minutes === m && inc === i ? 'active' : ''} onClick={() => { setMinutes(m as number); setInc(i as number); }}>{l}</button>
          ))}
        </div>
      </div>
      <div className="field">
        <label>Start from a position (optional FEN)</label>
        <input value={fen} onChange={(e) => setFen(e.target.value)} placeholder="Leave empty for the normal starting position" />
      </div>
      <button className="btn btn-primary btn-lg btn-block" onClick={() => {
        if (fen) { try { new Chess(fen); } catch { alert('That FEN is not valid.'); return; } }
        onStart({ level, color, minutes, inc, fen: fen || undefined });
      }}>Start game</button>
    </div>
  );
}

function ComputerGame({ setup, onNew, goal }: { setup: Setup; onNew: () => void; goal: string | null }) {
  const { me } = useAuth();
  const nav = useNavigate();
  const [myColor] = useState<'white' | 'black'>(() => (setup.color === 'random' ? (Math.random() < 0.5 ? 'white' : 'black') : setup.color));
  const [moves, setMoves] = useState<string[]>([]);
  const [ply, setPly] = useState(0);
  const [result, setResult] = useState<{ winner: 'white' | 'black' | null; reason: string } | null>(null);
  const [savedId, setSavedId] = useState<string | null>(null);
  const [thinking, setThinking] = useState(false);
  const [flip, setFlip] = useState(false);
  const timed = setup.minutes > 0;
  const [clocks, setClocks] = useState({ white: setup.minutes * 60000, black: setup.minutes * 60000 });
  const engineRef = useRef<Engine | null>(null);

  const { fens, last } = usePositions(moves, setup.fen);
  const fen = fens[fens.length - 1];
  const chess = useMemo(() => new Chess(fen), [fen]);
  const turn = chess.turn() === 'w' ? 'white' : 'black';

  useEffect(() => {
    engineRef.current = new Engine();
    return () => engineRef.current?.destroy();
  }, []);
  useEffect(() => setPly(fens.length - 1), [fens.length]);

  const finish = (winner: 'white' | 'black' | null, reason: string) => {
    setResult((r) => r || { winner, reason });
    sound.end();
  };

  // Check game end after every move.
  useEffect(() => {
    if (result) return;
    const c = new Chess(fen);
    if (c.isCheckmate()) finish(c.turn() === 'w' ? 'black' : 'white', 'mate');
    else if (c.isStalemate()) finish(null, 'stalemate');
    else if (c.isInsufficientMaterial()) finish(null, 'insufficient');
    else if (c.isThreefoldRepetition()) finish(null, 'repetition');
    else if (c.isDraw()) finish(null, 'fiftyMoves');
  }, [fen]);

  // Computer's move.
  useEffect(() => {
    if (result || turn === myColor || !engineRef.current) return;
    let cancelled = false;
    setThinking(true);
    const started = Date.now();
    engineRef.current.bestMove(fen, setup.level).then((uci) => {
      if (cancelled || !uci) return;
      const wait = Math.max(0, 350 - (Date.now() - started));
      setTimeout(() => {
        if (cancelled) return;
        const c = new Chess(fen);
        try {
          const mv = c.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] || 'q' });
          playMoveSound(mv.san);
          if (timed && moves.length >= 2) setClocks((k) => ({ ...k, [turn]: k[turn] + setup.inc * 1000 }));
          setMoves((m) => [...m, mv.san]);
        } catch { /* ignore */ }
        setThinking(false);
      }, wait);
    });
    return () => { cancelled = true; };
  }, [fen, turn, result]);

  // Local clocks.
  useEffect(() => {
    if (!timed || result || moves.length < 2) return;
    let lastT = Date.now();
    const t = setInterval(() => {
      const now = Date.now();
      const dt = now - lastT;
      lastT = now;
      setClocks((k) => {
        const v = k[turn] - dt;
        if (v <= 0) { finish(turn === 'white' ? 'black' : 'white', 'timeout'); return { ...k, [turn]: 0 }; }
        return { ...k, [turn]: v };
      });
    }, 100);
    return () => clearInterval(t);
  }, [turn, timed, result, moves.length]);

  // Save finished game to the player's history.
  useEffect(() => {
    if (!result || !me || savedId || moves.length < 2) return;
    api('/games/computer', {
      body: { moves, aiLevel: setup.level, color: myColor, winner: result.winner, endReason: result.reason, initialTime: setup.minutes * 60, increment: setup.inc, initialFen: setup.fen },
    }).then((r) => setSavedId(r.id)).catch(() => {});
  }, [result]);

  const onMove = (from: string, to: string, promotion?: string) => {
    if (result || turn !== myColor || ply !== fens.length - 1) return false;
    const c = new Chess(fen);
    try {
      const mv = c.move({ from, to, promotion: promotion || 'q' });
      playMoveSound(mv.san);
      if (timed && moves.length >= 2) setClocks((k) => ({ ...k, [turn]: k[turn] + setup.inc * 1000 }));
      setMoves((m) => [...m, mv.san]);
      return true;
    } catch { return false; }
  };

  const orientation = (myColor === 'white') !== flip ? 'white' : 'black';
  const bar = (color: 'white' | 'black') => (
    <div className="player-bar">
      <div className="player-name">
        <span className="dot" style={{ background: color === 'white' ? '#f5f5f5' : '#111', border: '1px solid var(--border)' }} />
        {color === myColor ? (me?.username || 'You') : `Stockfish level ${setup.level}`}
        {color !== myColor && thinking && <small>thinking...</small>}
      </div>
      {timed && <div className={`clock ${!result && turn === color && moves.length >= 2 ? 'running' : ''}`}>{formatClock(clocks[color])}</div>}
    </div>
  );

  const analyseLink = savedId ? `/analysis/${savedId}` : `/analysis?pgn=${encodeURIComponent(moves.join(' '))}${setup.fen ? `&fen=${encodeURIComponent(setup.fen)}` : ''}`;

  return (
    <div className="game-layout">
      <div className="board-col">
        {bar(orientation === 'white' ? 'black' : 'white')}
        <Board fen={fens[ply]} orientation={orientation} movable={!result && ply === fens.length - 1 ? myColor : 'none'} onMove={onMove} lastMove={last[ply]} />
        {bar(orientation)}
      </div>
      <aside className="side-col">
        <div className="card">
          <div className="row-between mb"><b>vs Computer {'\u00B7'} Level {setup.level}</b><small>{timed ? `${setup.minutes}+${setup.inc}` : 'Unlimited'}</small></div>
          {goal && <div className="offer mb">{'\u{1F3AF}'} Goal: {goal}</div>}
          <MoveList moves={moves} ply={ply} onSelect={setPly} />
          <div className="mt"><MoveNav ply={ply} max={fens.length - 1} onSelect={setPly} onFlip={() => setFlip(!flip)} /></div>
        </div>
        {result ? (
          <>
            <div className="result-box">
              <div className="score">{resultText(result.winner, 'x')}</div>
              <div>{END_REASONS[result.reason]} {'\u00B7'} {result.winner ? (result.winner === myColor ? 'You win!' : 'Computer wins') : 'Draw'}</div>
            </div>
            <div className="controls">
              <button className="btn btn-primary" onClick={onNew}>New game</button>
              <button className="btn" onClick={() => nav(analyseLink)}>{'\u{1F50D}'} Analyse</button>
            </div>
            {!me && <p className="dim center" style={{ fontSize: '0.85rem' }}><Link to="/register">Create an account</Link> to save your games.</p>}
          </>
        ) : (
          <div className="controls">
            <button className="btn btn-danger" disabled={moves.length < 1} onClick={() => confirm('Resign?') && finish(myColor === 'white' ? 'black' : 'white', 'resign')}>{'\u2691'} Resign</button>
            <button className="btn" onClick={() => {
              if (moves.length < 2) return;
              const back = turn === myColor ? 2 : 1;
              engineRef.current?.stop();
              setThinking(false);
              setMoves((m) => m.slice(0, Math.max(0, m.length - back)));
            }}>{'\u21B6'} Takeback</button>
          </div>
        )}
      </aside>
    </div>
  );
}
