import { useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { getSocket } from '../lib/socket';
import { useToast } from '../lib/toast';
import { PERF_ICONS, tcLabel } from '../lib/format';
import Chat from '../components/Chat';
import MiniBoard from '../components/MiniBoard';

function useNow(offset: number) {
  const [now, setNow] = useState(Date.now() + offset);
  useEffect(() => { const t = setInterval(() => setNow(Date.now() + offset), 500); return () => clearInterval(t); }, [offset]);
  return now;
}
const mmss = (ms: number) => {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return `${h ? `${h}:` : ''}${String(m).padStart(h ? 2 : 1, '0')}:${String(s % 60).padStart(2, '0')}`;
};

export default function TournamentView() {
  const { id } = useParams();
  const { me } = useAuth();
  const toast = useToast();
  const [t, setT] = useState<any>(null);
  const [error, setError] = useState('');
  const [offset, setOffset] = useState(0);
  const [page, setPage] = useState(0);
  const pending = useRef<number | null>(null);
  const now = useNow(offset);

  const load = () => api(`/tournaments/${id}`).then((d) => { setT(d); setOffset(d.serverNow - Date.now()); }).catch((e) => setError(e.message));
  useEffect(() => {
    load();
    const s = getSocket();
    const join = () => s.emit('tour:join', { id });
    join();
    // Throttle reloads: many games can finish at once.
    const onUpdate = () => { if (pending.current) return; pending.current = window.setTimeout(() => { pending.current = null; load(); }, 700); };
    s.on('connect', join);
    s.on('tour:update', onUpdate);
    s.on('tour:finished', onUpdate);
    const poll = setInterval(load, 15000);
    return () => { s.emit('tour:leave', { id }); s.off('connect', join); s.off('tour:update', onUpdate); s.off('tour:finished', onUpdate); clearInterval(poll); if (pending.current) clearTimeout(pending.current); };
  }, [id]);

  const act = async (what: 'join' | 'withdraw' | 'start') => {
    try { await api(`/tournaments/${id}/${what}`, { method: 'POST' }); load(); }
    catch (e: any) { toast.push({ text: e.message, kind: 'error' }); }
  };

  if (error) return <div className="card empty">{error} <Link to="/tournaments">All tournaments</Link></div>;
  if (!t) return <div className="spinner" />;

  const startsAt = new Date(t.startsAt).getTime();
  const endsAt = startsAt + t.durationMin * 60_000;
  const mine = me && t.standings.find((s: any) => s.userId === me.id);
  const myGame = me && t.ongoing.find((g: any) => g.white?.id === me.id || g.black?.id === me.id);
  const perPage = 15;
  const rows = t.standings.slice(page * perPage, (page + 1) * perPage);
  const pages = Math.ceil(t.standings.length / perPage);
  const isCreator = me && (t.createdBy?.id === me.id || me.role === 'admin');

  return (
    <div className="container">
      <div className="tour-layout">
        <div className="stack">
          <div className="card">
            <div className="row-between" style={{ flexWrap: 'wrap', gap: 10 }}>
              <div>
                <h1 style={{ margin: 0 }}>{PERF_ICONS[t.perf]} {t.name}</h1>
                <p className="dim" style={{ margin: '4px 0 0' }}>
                  {t.system === 'arena' ? `Arena ${'\u00B7'} ${t.durationMin} minutes` : `Swiss ${'\u00B7'} ${t.nbRounds} rounds`} {'\u00B7'} {tcLabel(t.initialTime, t.increment)} {'\u00B7'} {t.rated ? 'Rated' : 'Casual'} {'\u00B7'} {t.nbPlayers} players
                  {t.team && <> {'\u00B7'} Team <Link to={`/team/${t.team.slug}`}>{t.team.name}</Link></>}
                  {t.createdBy && <> {'\u00B7'} by <Link to={`/@/${t.createdBy.username}`}>{t.createdBy.username}</Link></>}
                </p>
              </div>
              <div style={{ textAlign: 'right' }}>
                {t.status === 'created' && <><small>Starts in</small><div className="countdown">{mmss(startsAt - now)}</div></>}
                {t.status === 'started' && t.system === 'arena' && <><small>Ends in</small><div className="countdown">{mmss(endsAt - now)}</div></>}
                {t.status === 'started' && t.system === 'swiss' && <><small>Round {t.currentRound} / {t.nbRounds}</small>{t.nextRoundAt && new Date(t.nextRoundAt).getTime() > now && <div className="countdown">{mmss(new Date(t.nextRoundAt).getTime() - now)}</div>}</>}
                {t.status === 'finished' && <span className="badge">Finished</span>}
              </div>
            </div>
            {t.description && <p style={{ whiteSpace: 'pre-wrap' }}>{t.description}</p>}
            <div className="row mt" style={{ flexWrap: 'wrap' }}>
              {t.status !== 'finished' && me && !t.joined && !(t.system === 'swiss' && t.status === 'started') && <button className="btn btn-primary btn-lg" onClick={() => act('join')}>Join</button>}
              {t.status !== 'finished' && me && t.joined && <button className="btn" onClick={() => act('withdraw')}>{t.status === 'started' ? 'Pause / withdraw' : 'Withdraw'}</button>}
              {t.status === 'created' && isCreator && <button className="btn" onClick={() => act('start')}>Start now</button>}
              {!me && t.status !== 'finished' && <Link className="btn btn-primary" to="/login">Sign in to join</Link>}
              {myGame && <Link className="btn btn-primary" to={`/game/${myGame.id}`}>Go to your game</Link>}
            </div>
            {t.joined && t.status === 'started' && !myGame && t.system === 'arena' && <div className="offer mt">Waiting for an opponent... keep this page open, you will be paired automatically.</div>}
            {t.joined && t.status === 'created' && <div className="offer mt">You are in. Keep this page open; your first game starts automatically.</div>}
          </div>

          {t.status === 'finished' && t.standings.length > 0 && (
            <div className="card">
              <h2 className="card-title">Final standings</h2>
              <div className="podium">
                {[1, 0, 2].map((i) => t.standings[i] && (
                  <div key={i} className={`p${i + 1}`}>
                    <div style={{ fontSize: '1.6rem' }}>{['\u{1F947}', '\u{1F948}', '\u{1F949}'][i]}</div>
                    <Link to={`/@/${t.standings[i].username}`} style={{ color: 'inherit' }}><b>{t.standings[i].username}</b></Link>
                    <div>{t.standings[i].score} pts</div>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="card">
            <h2 className="card-title">Standings</h2>
            {!t.standings.length ? <div className="empty">No players yet.</div> : (
              <div className="table-wrap">
                <table className="table">
                  <thead><tr><th>#</th><th>Player</th><th className="hide-mobile">{t.system === 'arena' ? 'Results' : 'Rounds'}</th><th>{t.system === 'swiss' ? 'Buchholz' : 'Wins'}</th><th>Score</th></tr></thead>
                  <tbody>
                    {rows.map((s: any) => (
                      <tr key={s.userId} style={mine?.userId === s.userId ? { background: 'var(--accent-soft)' } : undefined}>
                        <td>{s.rank}</td>
                        <td>
                          <Link to={`/@/${s.username}`}>{s.username}</Link> <small>{s.rating}</small>
                          {s.fire && <span title="On fire: double points" style={{ marginLeft: 4 }}>{'\u{1F525}'}</span>}
                          {s.withdrawn && <small> (paused)</small>}
                        </td>
                        <td className="hide-mobile sheet">
                          {s.sheet.map((e: any, i: number) => {
                            const txt = e.r === 'bye' ? '1' : String(e.p);
                            return e.g ? <Link key={i} to={`/game/${e.g}`} className={e.f ? 'fire' : ''} title={e.b ? 'Berserk' : undefined} style={{ color: e.f ? undefined : 'inherit' }}>{txt}{e.b ? '\u2022' : ''}</Link> : <span key={i} title="Bye">{txt}</span>;
                          })}
                        </td>
                        <td>{s.tieBreak}</td>
                        <td><b>{s.score}</b></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {pages > 1 && (
              <div className="row mt" style={{ justifyContent: 'center' }}>
                <button className="btn btn-sm" disabled={page === 0} onClick={() => setPage(page - 1)}>{'\u2190'}</button>
                <small>Page {page + 1} / {pages}</small>
                <button className="btn btn-sm" disabled={page + 1 >= pages} onClick={() => setPage(page + 1)}>{'\u2192'}</button>
              </div>
            )}
          </div>

          {t.ongoing.length > 0 && (
            <div className="card">
              <h2 className="card-title">Games in progress</h2>
              <div className="mini-boards">
                {t.ongoing.slice(0, 9).map((g: any) => (
                  <Link key={g.id} to={`/game/${g.id}`} className="mini-game">
                    <div className="names"><span>{g.black?.username}</span></div>
                    <MiniBoard fen={g.fen} id={`tg-${g.id}`} />
                    <div className="names"><span>{g.white?.username}</span></div>
                  </Link>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="stack">
          {me ? <Chat room={`tour:${t.id}`} title="Tournament chat" /> : <div className="card dim">Sign in to chat.</div>}
          {t.recentGames.length > 0 && (
            <div className="card">
              <h3 className="card-title">Latest results</h3>
              <ul className="list">
                {t.recentGames.slice(0, 12).map((g: any) => (
                  <li key={g.id}><Link to={`/game/${g.id}`} style={{ flex: 1 }}>{g.white} <b>{g.winner === 'white' ? '1-0' : g.winner === 'black' ? '0-1' : '\u00BD-\u00BD'}</b> {g.black}</Link>{g.round ? <small>R{g.round}</small> : null}</li>
                ))}
              </ul>
            </div>
          )}
          <div className="card">
            <h3 className="card-title">Rules</h3>
            {t.system === 'arena' ? (
              <ul style={{ paddingLeft: 18, margin: 0, fontSize: '0.9rem' }}>
                <li>Win = 2 points, draw = 1, loss = 0.</li>
                <li>Two wins in a row and you are on fire {'\u{1F525}'}: following games count double until you fail to win.</li>
                <li>Berserk: halve your clock for +1 point if you win (after at least 7 moves).</li>
                <li>If you do not move within 30 seconds, you lose the game.</li>
              </ul>
            ) : (
              <ul style={{ paddingLeft: 18, margin: 0, fontSize: '0.9rem' }}>
                <li>Win = 1 point, draw = {'\u00BD'}, bye = 1.</li>
                <li>Each round you face a player with a similar score you have not met.</li>
                <li>Ties are broken by Buchholz (sum of your opponents' scores).</li>
              </ul>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
