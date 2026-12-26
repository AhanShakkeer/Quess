import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Chess } from 'chess.js';
import Board from '../components/Board';
import { sound, playMoveSound } from '../lib/sound';

/**
 * Interactive lessons. Each step is a position plus a goal:
 *  - line: the expected moves (user, reply, user, ...); the first entry may be a list of acceptable moves
 *  - goal 'check' / 'mate': any move that gives check / checkmate is accepted
 */
interface Step { fen: string; text: string; line?: (string | string[])[]; goal?: 'check' | 'mate' }
interface Lesson { id: string; title: string; icon: string; intro: string; steps: Step[] }

export const LESSONS: Lesson[] = [
  {
    id: 'pieces', title: 'How the pieces move', icon: '\u265C', intro: 'Learn how every piece moves by capturing the enemy pawn.',
    steps: [
      { fen: 'k7/8/8/8/p7/8/8/R3K3 w - - 0 1', text: 'The rook moves in straight lines. Capture the pawn with the rook.', line: ['a1a4'] },
      { fen: 'k7/8/8/8/8/5p2/8/3BK3 w - - 0 1', text: 'The bishop moves diagonally. Capture the pawn.', line: ['d1f3'] },
      { fen: 'k7/8/8/7p/8/8/8/3QK3 w - - 0 1', text: 'The queen moves like a rook and a bishop together. Capture the pawn.', line: ['d1h5'] },
      { fen: 'k7/8/8/8/8/2p5/8/1N2K3 w - - 0 1', text: 'The knight jumps in an L shape: two squares one way, one square to the side. Capture the pawn.', line: ['b1c3'] },
      { fen: 'k7/8/8/8/8/3p4/4P3/4K3 w - - 0 1', text: 'Pawns move forward but capture diagonally. Capture the black pawn.', line: ['e2d3'] },
      { fen: 'k7/8/8/8/8/8/3p4/4K3 w - - 0 1', text: 'The king moves one square in any direction. Capture the pawn with the king.', line: ['e1d2'] },
    ],
  },
  {
    id: 'checkmate', title: 'Check and checkmate', icon: '\u265A', intro: 'Attack the king. If it cannot escape, you win.',
    steps: [
      { fen: '4k3/8/8/8/8/8/8/R3K3 w - - 0 1', text: 'Give check: attack the black king with your rook.', goal: 'check' },
      { fen: '6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1', text: 'The back-rank mate: the king is trapped by its own pawns. Deliver checkmate in one.', goal: 'mate' },
      { fen: '7k/8/6K1/8/8/8/8/Q7 w - - 0 1', text: 'Your king helps the queen. Checkmate in one move.', goal: 'mate' },
      { fen: 'r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4', text: 'The famous "Scholar\'s mate": the f7 pawn is only defended by the king. Checkmate.', goal: 'mate' },
    ],
  },
  {
    id: 'special', title: 'Special moves', icon: '\u2654', intro: 'Castling, en passant and promotion.',
    steps: [
      { fen: 'r3k2r/pppppppp/8/8/8/8/PPPPPPPP/R3K2R w KQkq - 0 1', text: 'Castle kingside: move your king two squares towards the rook. It keeps your king safe.', line: ['e1g1'] },
      { fen: '4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 1', text: 'Black just moved the pawn two squares to d5. Capture it "en passant" with your e5 pawn.', line: ['e5d6'] },
      { fen: 'k7/4P3/8/8/8/8/8/4K3 w - - 0 1', text: 'A pawn that reaches the last rank becomes a new piece. Promote your pawn to a queen.', line: ['e7e8q'] },
    ],
  },
  {
    id: 'tactics', title: 'Basic tactics', icon: '\u2658', intro: 'Forks and skewers win material.',
    steps: [
      { fen: 'r3k3/8/8/1N6/8/8/8/4K3 w - - 0 1', text: 'A fork attacks two pieces at once. Use the knight to attack the king and the rook.', line: ['b5c7', 'e8d7', 'c7a8'] },
      { fen: 'q7/8/8/3k4/8/8/8/4KB2 w - - 0 1', text: 'A skewer attacks a valuable piece with another behind it. Check the king with your bishop and win the queen.', line: ['f1g2', 'd5d4', 'g2a8'] },
    ],
  },
  {
    id: 'opening', title: 'Opening principles', icon: '\u{1F4D6}', intro: 'Control the centre, develop your pieces and castle early.',
    steps: [
      { fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', text: 'Start by controlling the centre. Push your king or queen pawn two squares.', line: [['e2e4', 'd2d4']] },
      { fen: 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2', text: 'Develop a knight towards the centre.', line: [['g1f3', 'b1c3']] },
      { fen: 'r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3', text: 'Develop your light-squared bishop to an active square (it aims at f7).', line: [['f1c4', 'f1b5']] },
      { fen: 'r1bqk1nr/pppp1ppp/2n5/2b1p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4', text: 'Now castle to bring your king to safety.', line: ['e1g1'] },
    ],
  },
];

export const PRACTICE = [
  { title: 'Queen and king vs king', fen: '8/8/8/4k3/8/8/8/KQ6 w - - 0 1', level: 8, goal: 'Checkmate the lone king' },
  { title: 'Rook and king vs king', fen: '8/8/8/4k3/8/8/8/KR6 w - - 0 1', level: 8, goal: 'Checkmate with king and rook' },
  { title: 'Win with an extra pawn', fen: '8/8/4k3/8/8/4K3/4P3/8 w - - 0 1', level: 8, goal: 'Promote the pawn and win' },
  { title: 'Hold the draw', fen: '8/8/4k3/4p3/8/4K3/8/8 w - - 0 1', level: 8, goal: 'Do not let Black promote' },
  { title: 'Beat a beginner bot', fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', level: 1, goal: 'Win a full game against level 1' },
];

const loadProgress = (): Record<string, number> => { try { return JSON.parse(localStorage.getItem('quess_lessons') || '{}'); } catch { return {}; } };
const saveProgress = (p: Record<string, number>) => localStorage.setItem('quess_lessons', JSON.stringify(p));

export default function Learn() {
  const progress = loadProgress();
  return (
    <div className="container">
      <h1>Learn chess</h1>
      <p className="dim">Short interactive lessons. Your progress is saved in this browser.</p>
      <div className="grid grid-2">
        {LESSONS.map((l, i) => {
          const done = (progress[l.id] || 0) >= l.steps.length;
          return (
            <Link key={l.id} to={`/learn/${l.id}`} className={`card card-link lesson-card ${done ? 'done' : ''}`}>
              <div className="num">{done ? '\u2713' : i + 1}</div>
              <div>
                <h3 style={{ margin: '0 0 4px' }}>{l.icon} {l.title}</h3>
                <p className="dim" style={{ margin: 0 }}>{l.intro}</p>
                <small>{Math.min(progress[l.id] || 0, l.steps.length)} / {l.steps.length} steps</small>
              </div>
            </Link>
          );
        })}
      </div>
      <h2 className="mt">Practice against the computer</h2>
      <p className="dim">Play these positions against Stockfish to master the essential techniques.</p>
      <div className="grid grid-3">
        {PRACTICE.map((p) => (
          <Link key={p.title} className="card card-link" to={`/computer?fen=${encodeURIComponent(p.fen)}&level=${p.level}&color=white&goal=${encodeURIComponent(p.goal)}`}>
            <h3 style={{ marginTop: 0 }}>{p.title}</h3>
            <p className="dim" style={{ margin: 0 }}>{p.goal}</p>
          </Link>
        ))}
      </div>
      <div className="grid grid-3 mt">
        <Link className="card card-link" to="/puzzles"><h3 style={{ marginTop: 0 }}>{'\u{1F9E9}'} Puzzles</h3><p className="dim" style={{ margin: 0 }}>Thousands of tactics from real games.</p></Link>
        <Link className="card card-link" to="/explorer"><h3 style={{ marginTop: 0 }}>{'\u{1F4D6}'} Opening explorer</h3><p className="dim" style={{ margin: 0 }}>See what strong players play.</p></Link>
        <Link className="card card-link" to="/analysis"><h3 style={{ marginTop: 0 }}>{'\u{1F50E}'} Analysis board</h3><p className="dim" style={{ margin: 0 }}>Study any position with Stockfish.</p></Link>
      </div>
    </div>
  );
}

const toMove = (u: string) => ({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });

export function LessonPage() {
  const { lessonId } = useParams();
  const nav = useNavigate();
  const lesson = LESSONS.find((l) => l.id === lessonId);
  const [stepIdx, setStepIdx] = useState(() => Math.min(loadProgress()[lessonId || ''] || 0, (lesson?.steps.length || 1) - 1));
  const [fen, setFen] = useState('');
  const [pos, setPos] = useState(0);
  const [last, setLast] = useState<[string, string] | null>(null);
  const [state, setState] = useState<'play' | 'done' | 'wrong'>('play');
  const step = lesson?.steps[stepIdx];

  useEffect(() => { if (step) { setFen(step.fen); setPos(0); setLast(null); setState('play'); } }, [stepIdx, lessonId]);
  if (!lesson || !step) return <div className="card empty">Lesson not found. <Link to="/learn">Back to lessons</Link></div>;

  const complete = () => {
    setState('done');
    sound.success();
    const p = loadProgress();
    p[lesson.id] = Math.max(p[lesson.id] || 0, stepIdx + 1);
    saveProgress(p);
  };

  const onMove = (from: string, to: string, promotion?: string) => {
    if (state === 'done') return false;
    const c = new Chess(fen);
    let mv;
    try { mv = c.move({ from, to, promotion: promotion || 'q' }); } catch { return false; }
    const uci = mv.from + mv.to + (mv.promotion || '');
    let ok = false;
    if (step.goal === 'check') ok = c.inCheck();
    else if (step.goal === 'mate') ok = c.isCheckmate();
    else if (step.line) {
      const exp = step.line[pos];
      ok = (Array.isArray(exp) ? exp : [exp]).some((e) => uci === e || (e.length === 4 && uci.startsWith(e) && !mv.promotion));
    }
    if (!ok) {
      sound.error();
      setState('wrong');
      return false;
    }
    playMoveSound(mv.san);
    setFen(c.fen()); setLast([mv.from, mv.to]); setState('play');
    if (step.goal || !step.line || pos + 1 >= step.line.length) { complete(); return true; }
    const reply = step.line[pos + 1] as string;
    setTimeout(() => {
      const r = c.move(toMove(reply));
      playMoveSound(r.san);
      setFen(c.fen()); setLast([r.from, r.to]); setPos(pos + 2);
      if (pos + 2 >= step.line!.length) complete();
    }, 450);
    return true;
  };

  const color = step.fen.split(' ')[1] === 'w' ? 'white' : 'black';
  const lastStep = stepIdx + 1 >= lesson.steps.length;
  return (
    <div className="game-layout">
      <div className="board-col">
        {fen && <Board fen={fen} orientation={color} movable={state === 'done' ? 'none' : color} onMove={onMove} lastMove={last} id="lesson" />}
      </div>
      <aside className="side-col">
        <div className="card">
          <p style={{ margin: 0 }}><Link to="/learn">{'\u2190'} All lessons</Link></p>
          <h2>{lesson.icon} {lesson.title}</h2>
          <div className="progress mb"><div style={{ width: `${((stepIdx + (state === 'done' ? 1 : 0)) / lesson.steps.length) * 100}%` }} /></div>
          <small>Step {stepIdx + 1} of {lesson.steps.length}</small>
          <p style={{ fontSize: '1.05rem' }}>{step.text}</p>
          {state === 'wrong' && <div className="feedback bad">Not quite. Try again.</div>}
          {state === 'done' && <div className="feedback good">{lastStep ? 'Lesson complete. Well done.' : 'Correct.'}</div>}
          <div className="row mt">
            <button className="btn" disabled={stepIdx === 0} onClick={() => setStepIdx(stepIdx - 1)}>Previous</button>
            <button className="btn" onClick={() => { setFen(step.fen); setPos(0); setLast(null); setState('play'); }}>Restart step</button>
            {state === 'done' && !lastStep && <button className="btn btn-primary" onClick={() => setStepIdx(stepIdx + 1)}>Next</button>}
            {state === 'done' && lastStep && <button className="btn btn-primary" onClick={() => {
              const i = LESSONS.findIndex((l) => l.id === lesson.id);
              nav(LESSONS[i + 1] ? `/learn/${LESSONS[i + 1].id}` : '/learn');
              if (LESSONS[i + 1]) setStepIdx(0);
            }}>{LESSONS[LESSONS.findIndex((l) => l.id === lesson.id) + 1] ? 'Next lesson' : 'Finish'}</button>}
          </div>
        </div>
      </aside>
    </div>
  );
}
