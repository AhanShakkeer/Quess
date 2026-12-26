import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Chess } from 'chess.js';
import Board from '../components/Board';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { sound, playMoveSound } from '../lib/sound';

interface Puzzle { id: string; fen: string; moves: string[]; rating: number; plays: number; themes: string[]; gameUrl?: string; opening?: string; date?: string }
type Status = 'loading' | 'playing' | 'solved' | 'failed' | 'error';

const DIFFICULTIES = [
  { id: 'easiest', name: 'Easiest' }, { id: 'easier', name: 'Easier' }, { id: 'normal', name: 'Normal' },
  { id: 'harder', name: 'Harder' }, { id: 'hardest', name: 'Hardest' },
];

const prettyTheme = (t: string) => t.replace(/([A-Z])/g, ' $1').replace(/^./, (c) => c.toUpperCase()).replace(/In(\d)/, 'in $1');

export default function Puzzles({ daily }: { daily?: boolean }) {
  const { id } = useParams();
  const nav = useNavigate();
  const { me } = useAuth();
  const [puzzle, setPuzzle] = useState<Puzzle | null>(null);
  const [fen, setFen] = useState('');
  const [step, setStep] = useState(1);
  const [status, setStatus] = useState<Status>('loading');
  const [msg, setMsg] = useState<{ kind: 'good' | 'bad' | 'info'; text: string } | null>(null);
  const [last, setLast] = useState<[string, string] | null>(null);
  const [hint, setHint] = useState<string | null>(null);
  const [mistake, setMistake] = useState(false);
  const [result, setResult] = useState<{ rating?: number; ratingDiff?: number } | null>(null);
  const [difficulty, setDifficulty] = useState(() => localStorage.getItem('quess_puzzle_diff') || 'normal');
  const [theme, setTheme] = useState(() => localStorage.getItem('quess_puzzle_theme') || '');
  const [themes, setThemes] = useState<{ theme: string; count: number }[]>([]);
  const [streak, setStreak] = useState(0);
  const [myRating, setMyRating] = useState<number | null>(null);
  const [error, setError] = useState('');
  const reported = useRef(false);
  const timers = useRef<number[]>([]);

  const later = (fn: () => void, ms: number) => { timers.current.push(window.setTimeout(fn, ms)); };
  useEffect(() => () => timers.current.forEach(clearTimeout), []);
  useEffect(() => { api('/puzzles/themes').then(setThemes).catch(() => {}); }, []);
  useEffect(() => {
    if (me) api(`/users/${me.username}`).then((u) => setMyRating(u.ratings?.puzzle?.rating ?? 1500)).catch(() => {});
  }, [me]);

  const start = (p: Puzzle) => {
    timers.current.forEach(clearTimeout);
    timers.current = [];
    reported.current = false;
    setPuzzle(p); setFen(p.fen); setStep(1); setStatus('playing'); setMistake(false); setResult(null); setHint(null); setLast(null);
    setMsg({ kind: 'info', text: 'Watch your opponent\'s move...' });
    later(() => {
      const c = new Chess(p.fen);
      const u = p.moves[0];
      const mv = c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });
      playMoveSound(mv.san);
      setFen(c.fen()); setLast([mv.from, mv.to]);
      setMsg({ kind: 'info', text: `Find the best move for ${c.turn() === 'w' ? 'White' : 'Black'}.` });
    }, 600);
  };

  const load = async () => {
    setStatus('loading'); setError('');
    try {
      const p = daily ? await api('/puzzles/daily') : id ? await api(`/puzzles/${id}`) : await api(`/puzzles/next?difficulty=${difficulty}&theme=${theme}`);
      start(p);
    } catch (e: any) { setStatus('error'); setError(e.message); }
  };
  useEffect(() => { load(); }, [id, daily]);

  const report = async (win: boolean) => {
    if (reported.current || !puzzle) return;
    reported.current = true;
    try {
      const r = await api(`/puzzles/${puzzle.id}/result`, { method: 'POST', body: { win } });
      setResult(r);
      if (r.rating) setMyRating(r.rating);
    } catch { /* ignore */ }
  };

  const solved = () => {
    setStatus('solved');
    sound.success();
    setMsg({ kind: 'good', text: mistake ? 'Solved, but with a mistake. Practice makes perfect.' : 'Excellent. Puzzle solved.' });
    if (!mistake) setStreak((s) => s + 1);
    report(!mistake);
  };

  const onMove = (from: string, to: string, promotion?: string) => {
    if (!puzzle || status !== 'playing') return false;
    const c = new Chess(fen);
    let mv;
    try { mv = c.move({ from, to, promotion: promotion || 'q' }); } catch { return false; }
    const expected = puzzle.moves[step];
    const uci = mv.from + mv.to + (mv.promotion || '');
    setHint(null);
    if (uci === expected || c.isCheckmate()) {
      playMoveSound(mv.san);
      setFen(c.fen()); setLast([mv.from, mv.to]);
      if (step + 1 >= puzzle.moves.length || c.isCheckmate()) { solved(); return true; }
      setMsg({ kind: 'good', text: 'Best move. Keep going...' });
      const reply = puzzle.moves[step + 1];
      later(() => {
        const r = c.move({ from: reply.slice(0, 2), to: reply.slice(2, 4), promotion: reply[4] });
        playMoveSound(r.san);
        setFen(c.fen()); setLast([r.from, r.to]); setStep(step + 2);
      }, 450);
      return true;
    }
    // Wrong move: show it briefly, then take it back.
    sound.error();
    setFen(c.fen()); setLast([mv.from, mv.to]);
    setMistake(true);
    setStreak(0);
    report(false);
    setMsg({ kind: 'bad', text: `${mv.san} is not the move. Try something else.` });
    const back = fen;
    later(() => { setFen(back); setLast(null); }, 700);
    return true;
  };

  const showSolution = () => {
    if (!puzzle) return;
    report(false);
    setStatus('failed');
    setMistake(true);
    setStreak(0);
    const c = new Chess(fen);
    puzzle.moves.slice(step).forEach((u, i) => later(() => {
      const r = c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });
      playMoveSound(r.san);
      setFen(c.fen()); setLast([r.from, r.to]);
    }, 500 * (i + 1)));
    setMsg({ kind: 'bad', text: 'Here is the solution.' });
  };

  const next = () => {
    if (id || daily) nav('/puzzles');
    else load();
  };

  const solutionPgn = () => {
    if (!puzzle) return '';
    const c = new Chess(puzzle.fen);
    return puzzle.moves.map((u) => c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }).san).join(' ');
  };

  const color = puzzle && fen ? (new Chess(puzzle.fen).turn() === 'w' ? 'black' : 'white') : 'white';
  const hintStyles = hint ? { [hint]: { background: 'radial-gradient(circle, rgba(80,160,255,.75) 30%, transparent 70%)' } } : undefined;
  const done = status === 'solved' || status === 'failed';

  return (
    <div className="game-layout">
      <div className="board-col">
        {status === 'error' ? <div className="card empty">{error}</div> : fen ? (
          <Board fen={fen} orientation={color} movable={status === 'playing' && step % 2 === 1 ? color : 'none'} onMove={onMove} lastMove={last} id="puzzle" extraSquareStyles={hintStyles} />
        ) : <div className="card"><div className="spinner" /></div>}
      </div>
      <aside className="side-col">
        <div className="card">
          <div className="row-between">
            <h2 style={{ margin: 0 }}>{daily ? 'Daily puzzle' : 'Puzzle training'}</h2>
            {myRating !== null && <span className="badge" title="Your puzzle rating">{'\u{1F9E9}'} {myRating}</span>}
          </div>
          {puzzle && (
            <p className="dim" style={{ fontSize: '0.88rem' }}>
              Puzzle <Link to={`/puzzles/${puzzle.id}`}>#{puzzle.id}</Link> {'\u00B7'} rating {done ? <b>{puzzle.rating}</b> : 'hidden'} {'\u00B7'} played {puzzle.plays.toLocaleString()} times
              {puzzle.date && <> {'\u00B7'} {puzzle.date}</>}
            </p>
          )}
          {msg && <div className={`feedback ${msg.kind}`}>{msg.text}
            {result?.ratingDiff !== undefined && result.ratingDiff !== 0 && <div className={result.ratingDiff > 0 ? 'up' : 'down'}>{result.ratingDiff > 0 ? '+' : ''}{result.ratingDiff} rating</div>}
          </div>}
          {!me && <p className="dim" style={{ fontSize: '0.85rem' }}><Link to="/register">Create an account</Link> to get a puzzle rating and track progress.</p>}
          <div className="row mt" style={{ flexWrap: 'wrap' }}>
            {status === 'playing' && <>
              <button className="btn" onClick={() => { if (puzzle) { setHint(puzzle.moves[step].slice(0, 2)); setMistake(true); } }}>Hint</button>
              <button className="btn btn-ghost" onClick={showSolution}>View solution</button>
            </>}
            {done && <>
              <button className="btn btn-primary" onClick={next}>Next puzzle</button>
              <button className="btn" onClick={() => puzzle && start(puzzle)}>Retry</button>
              <Link className="btn" to={`/analysis?fen=${encodeURIComponent(puzzle!.fen)}&pgn=${encodeURIComponent(solutionPgn())}`}>Analyse</Link>
            </>}
          </div>
          {streak > 1 && <p className="mt"><b>{'\u{1F525}'} {streak}</b> puzzles in a row solved</p>}
          {done && puzzle && (
            <div className="mt">
              <small>Themes</small>
              <div className="row" style={{ flexWrap: 'wrap', gap: 6, marginTop: 4 }}>{puzzle.themes.map((t) => <span key={t} className="badge">{prettyTheme(t)}</span>)}</div>
              {puzzle.gameUrl && <p style={{ fontSize: '0.85rem' }}><a href={puzzle.gameUrl} target="_blank" rel="noreferrer">Source game on Lichess</a></p>}
            </div>
          )}
        </div>

        {!daily && !id && (
          <div className="card">
            <h3 style={{ marginTop: 0 }}>Difficulty</h3>
            <div className="segmented mb">
              {DIFFICULTIES.map((d) => <button key={d.id} className={difficulty === d.id ? 'active' : ''} onClick={() => { setDifficulty(d.id); localStorage.setItem('quess_puzzle_diff', d.id); }}>{d.name}</button>)}
            </div>
            <h3>Theme</h3>
            <div className="row" style={{ flexWrap: 'wrap', gap: 6, maxHeight: 200, overflowY: 'auto' }}>
              <button className={`theme-chip ${!theme ? 'active' : ''}`} onClick={() => { setTheme(''); localStorage.setItem('quess_puzzle_theme', ''); }}>All</button>
              {themes.slice(0, 40).map((t) => (
                <button key={t.theme} className={`theme-chip ${theme === t.theme ? 'active' : ''}`} onClick={() => { setTheme(t.theme); localStorage.setItem('quess_puzzle_theme', t.theme); }}>
                  {prettyTheme(t.theme)}
                </button>
              ))}
            </div>
            <button className="btn btn-block mt" onClick={load}>Get a puzzle with these settings</button>
          </div>
        )}
        {(daily || id) && <p className="center"><Link to="/puzzles">Go to puzzle training {'\u2192'}</Link></p>}
      </aside>
    </div>
  );
}
