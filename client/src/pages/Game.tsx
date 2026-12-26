import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Chess } from 'chess.js';
import Board from '../components/Board';
import Clock from '../components/Clock';
import MoveList, { MoveNav } from '../components/MoveList';
import Chat from '../components/Chat';
import { getSocket, emitAck } from '../lib/socket';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { useToast } from '../lib/toast';
import { playMoveSound, sound } from '../lib/sound';
import { END_REASONS, PERF_NAMES, resultText, tcLabel } from '../lib/format';

export function usePositions(moves: string[], initialFen?: string | null) {
  return useMemo(() => {
    const c = initialFen ? new Chess(initialFen) : new Chess();
    const fens = [c.fen()];
    const last: ([string, string] | null)[] = [null];
    for (const m of moves) {
      try {
        const mv = c.move(m);
        fens.push(c.fen());
        last.push([mv.from, mv.to]);
      } catch { break; }
    }
    return { fens, last };
  }, [moves.join(' '), initialFen]);
}

export default function GamePage() {
  const { id } = useParams();
  const { me } = useAuth();
  const nav = useNavigate();
  const toast = useToast();
  const [g, setG] = useState<any>(null);
  const [syncedAt, setSyncedAt] = useState(Date.now());
  const [ply, setPly] = useState(0);
  const [follow, setFollow] = useState(true);
  const [flip, setFlip] = useState(false);
  const [error, setError] = useState('');
  const lastLen = useRef(0);

  const adopt = useCallback((st: any) => {
    if (!st) return;
    setG(st);
    setSyncedAt(Date.now());
    if (st.moves.length > lastLen.current && lastLen.current > 0) playMoveSound(st.moves[st.moves.length - 1]);
    lastLen.current = st.moves.length;
  }, []);

  useEffect(() => {
    const s = getSocket();
    let active = true;
    lastLen.current = 0;
    setG(null);
    setFollow(true);
    const join = async () => {
      const st = await emitAck('game:join', { gameId: id });
      if (!active) return;
      if (st) adopt(st);
      else {
        try { adopt(await api(`/games/${id}`)); } catch (e: any) { setError(e.message); }
      }
    };
    join();
    const onState = (st: any) => st.id === id && adopt(st);
    const onEnd = (st: any) => { if (st.id === id) { adopt(st); sound.end(); } };
    const onRematch = ({ gameId }: any) => nav(`/game/${gameId}`);
    s.on('game:move', onState);
    s.on('game:state', onState);
    s.on('game:end', onEnd);
    s.on('game:rematch', onRematch);
    s.on('connect', join);
    return () => {
      active = false;
      s.off('game:move', onState); s.off('game:state', onState); s.off('game:end', onEnd); s.off('game:rematch', onRematch); s.off('connect', join);
      s.emit('game:leave', { gameId: id });
    };
  }, [id, adopt, nav]);

  const moves: string[] = g?.moves || [];
  const { fens, last } = usePositions(moves, g?.initialFen);
  useEffect(() => { if (follow) setPly(fens.length - 1); }, [fens.length, follow]);

  if (error) return <div className="card center"><h2>{error}</h2><Link to="/">Back to home</Link></div>;
  if (!g) return <div className="spinner" />;

  const myColor = me && g.white?.id === me.id ? 'white' : me && g.black?.id === me.id ? 'black' : null;
  const orientation = ((myColor || 'white') === 'white') !== flip ? 'white' : 'black';
  const playing = g.status === 'started' && !!myColor && g.live;
  const atLatest = ply === fens.length - 1;
  const oppColor = myColor === 'white' ? 'black' : 'white';
  const myMoves = myColor === 'white' ? Math.ceil(moves.length / 2) : Math.floor(moves.length / 2);

  const onMove = (from: string, to: string, promotion?: string) => {
    if (!playing || !atLatest) return false;
    const c = new Chess(g.fen);
    let mv;
    try { mv = c.move({ from, to, promotion: promotion || 'q' }); } catch { return false; }
    // Optimistic update; the server confirms (or corrects) right after.
    setG({ ...g, fen: c.fen(), moves: [...moves, mv.san], turn: oppColor, drawOffer: g.drawOffer === oppColor ? null : g.drawOffer });
    lastLen.current = moves.length + 1;
    playMoveSound(mv.san);
    emitAck('game:move', { gameId: id, uci: from + to + (mv.promotion || '') }).then((r) => {
      if (!r?.ok) {
        toast.push({ text: r?.error || 'Move rejected', kind: 'error' });
        emitAck('game:join', { gameId: id }).then(adopt);
      }
    });
    return true;
  };

  const player = (color: 'white' | 'black') => {
    const p = g[color];
    const name = p?.username || (g.aiColor === color ? `Computer level ${g.aiLevel}` : 'Anonymous');
    const rating = color === 'white' ? (p?.rating ?? g.whiteRating) : (p?.rating ?? g.blackRating);
    const diff = g.ratingDiff ? g.ratingDiff[color] : color === 'white' ? g.whiteRatingDiff : g.blackRatingDiff;
    const running = g.live && g.status === 'started' && g.clockRunning && g.turn === color;
    return (
      <div className="player-bar">
        <div className="player-name">
          <span className="dot" style={{ background: color === 'white' ? '#f5f5f5' : '#111', border: '1px solid var(--border)' }} />
          {p?.username ? <Link to={`/@/${p.username}`}>{name}</Link> : name}
          {rating && <small>{rating}{p?.provisional ? '?' : ''}</small>}
          {diff != null && <span className={`rating-diff ${diff >= 0 ? 'up' : 'down'}`}>{diff >= 0 ? '+' : ''}{diff}</span>}
          {g.berserk?.[color] && <span title="Berserk" className="badge badge-live">{'\u26A1'} Berserk</span>}
        </div>
        {g.live && g.clocks && <Clock ms={g.clocks[color]} running={running} syncedAt={syncedAt} />}
      </div>
    );
  };

  const resultLine = g.status !== 'started' && (
    <div className="result-box">
      <div className="score">{resultText(g.winner, g.status)}</div>
      <div>{END_REASONS[g.endReason || g.status] || g.status}{g.winner && g.status !== 'aborted' ? ` \u00B7 ${g.winner === 'white' ? 'White' : 'Black'} is victorious` : ''}</div>
    </div>
  );

  return (
    <div className="game-layout">
      <div className="board-col">
        {player(orientation === 'white' ? 'black' : 'white')}
        <Board
          fen={fens[ply] || g.fen}
          orientation={orientation}
          movable={playing && atLatest ? (myColor as any) : 'none'}
          onMove={onMove}
          lastMove={last[ply]}
        />
        {player(orientation)}
      </div>

      <aside className="side-col">
        <div className="card">
          <div className="row-between mb">
            <div>
              <b>{tcLabel(g.initialTime, g.increment)} {'\u00B7'} {PERF_NAMES[g.perf] || g.perf}</b>
              <div><small>{g.rated ? 'Rated' : 'Casual'}{g.tournamentId ? ' \u00B7 Tournament' : ''}{g.aiLevel ? ' \u00B7 vs Computer' : ''}</small></div>
            </div>
            {g.status === 'started' && g.live ? <span className="badge badge-live">{'\u25CF'} Live</span> : <span className="badge">Finished</span>}
          </div>
          {g.opening && <p className="dim" style={{ fontSize: '0.85rem' }}>{g.opening}</p>}
          {g.live && g.status === 'started' && g.firstMoveDeadline && myColor === g.turn && <FirstMoveNotice deadline={g.firstMoveDeadline} serverNow={g.serverNow} />}
          <MoveList moves={moves} ply={ply} onSelect={(p) => { setPly(p); setFollow(p === fens.length - 1); }} />
          <div className="mt"><MoveNav ply={ply} max={fens.length - 1} onSelect={(p) => { setPly(p); setFollow(p === fens.length - 1); }} onFlip={() => setFlip(!flip)} /></div>
        </div>

        {resultLine}

        {playing && (
          <div className="card stack">
            {g.drawOffer === oppColor && (
              <div className="offer"><span>Your opponent offers a draw</span>
                <span className="row">
                  <button className="btn btn-sm btn-primary" onClick={() => getSocket().emit('game:draw', { gameId: id })}>Accept</button>
                  <button className="btn btn-sm" onClick={() => getSocket().emit('game:draw:decline', { gameId: id })}>Decline</button>
                </span>
              </div>
            )}
            {g.drawOffer === myColor && <div className="offer">Draw offer sent...</div>}
            <div className="controls">
              {moves.length < 2 && !g.tournamentId ? (
                <button className="btn" onClick={() => getSocket().emit('game:abort', { gameId: id })}>Abort game</button>
              ) : (
                <>
                  <button className="btn" disabled={moves.length < 2 || g.drawOffer === myColor} onClick={() => getSocket().emit('game:draw', { gameId: id })}>{'\u00BD'} Offer draw</button>
                  <button className="btn btn-danger" onClick={() => confirm('Resign this game?') && getSocket().emit('game:resign', { gameId: id })}>{'\u2691'} Resign</button>
                </>
              )}
              {g.tournamentSystem === 'arena' && myMoves === 0 && !g.berserk?.[myColor!] && (
                <button className="btn" title="Halve your clock for an extra tournament point" onClick={() => getSocket().emit('game:berserk', { gameId: id })}>{'\u26A1'} Berserk</button>
              )}
            </div>
          </div>
        )}

        {g.status !== 'started' && (
          <div className="card stack">
            {myColor && g.live && !g.tournamentId && g.rematchOffer === oppColor && (
              <div className="offer"><span>Your opponent wants a rematch</span>
                <span className="row">
                  <button className="btn btn-sm btn-primary" onClick={() => getSocket().emit('game:rematch', { gameId: id })}>Accept</button>
                  <button className="btn btn-sm" onClick={() => getSocket().emit('game:rematch:decline', { gameId: id })}>Decline</button>
                </span>
              </div>
            )}
            <div className="controls">
              {myColor && g.live && !g.tournamentId && !g.aiLevel && (
                <button className="btn btn-primary" disabled={g.rematchOffer === myColor} onClick={() => getSocket().emit('game:rematch', { gameId: id })}>
                  {g.rematchOffer === myColor ? 'Rematch offered...' : '\u21BA Rematch'}
                </button>
              )}
              {g.tournamentId && <Link className="btn btn-primary" to={`/tournament/${g.tournamentId}`}>Back to tournament</Link>}
              {g.status !== 'aborted' && <Link className="btn" to={`/analysis/${id}`}>{'\u{1F50D}'} Analyse</Link>}
              <Link className="btn" to="/">New game</Link>
              {g.status !== 'aborted' && <a className="btn" href={`/api/games/${id}/pgn`}>PGN</a>}
            </div>
          </div>
        )}

        {myColor && !g.aiLevel && <Chat room={`game:${id}`} title="Game chat" />}
        {!myColor && g.live && g.status === 'started' && <p className="dim center">You are watching this game live.</p>}
      </aside>
    </div>
  );
}

function FirstMoveNotice({ deadline, serverNow }: { deadline: number; serverNow: number }) {
  const [start] = useState(Date.now());
  const [, t] = useState(0);
  useEffect(() => { const i = setInterval(() => t((x) => x + 1), 500); return () => clearInterval(i); }, []);
  const left = Math.max(0, Math.round((deadline - serverNow - (Date.now() - start)) / 1000));
  return <div className="offer mb">Make your first move: {left}s left</div>;
}
