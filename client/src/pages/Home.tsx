import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../lib/auth';
import { getSocket, emitAck } from '../lib/socket';
import { api } from '../lib/api';
import { useToast } from '../lib/toast';
import { PERF_NAMES, tcLabel, perfOf, TIME_CONTROLS } from '../lib/format';
import { brand } from '../brand';
import Modal from '../components/Modal';
import TimeControlPicker from '../components/TimeControlPicker';
import MiniBoard from '../components/MiniBoard';

interface Seek { id: string; userId: string; username: string; rating: number; initialTime: number; increment: number; rated: boolean; color: string; perf: string }

export default function Home() {
  const { me } = useAuth();
  const nav = useNavigate();
  const toast = useToast();
  const [params, setParams] = useSearchParams();
  const [seeks, setSeeks] = useState<Seek[]>([]);
  const [waiting, setWaiting] = useState<string | null>(null); // "initial+inc"
  const [modal, setModal] = useState<null | 'custom' | 'friend'>(params.get('friend') ? 'friend' : null);
  const [stats, setStats] = useState<any>(null);
  const [live, setLive] = useState<any[]>([]);
  const [daily, setDaily] = useState<any>(null);
  const [tours, setTours] = useState<any>(null);
  const [top, setTop] = useState<any>(null);

  useEffect(() => { if (params.get('friend')) setModal('friend'); }, [params]);

  useEffect(() => {
    const s = getSocket();
    const onSeeks = (list: Seek[]) => {
      setSeeks(list);
      if (me) {
        const mine = list.find((x) => x.userId === me.id);
        setWaiting(mine ? `${mine.initialTime}+${mine.increment}` : null);
      }
    };
    const join = () => s.emit('lobby:join');
    join();
    s.on('connect', join);
    s.on('lobby:seeks', onSeeks);
    return () => { s.off('lobby:seeks', onSeeks); s.off('connect', join); s.emit('lobby:leave'); };
  }, [me]);

  useEffect(() => {
    api('/stats').then(setStats).catch(() => {});
    api('/games/live').then(setLive).catch(() => {});
    api('/puzzles/daily').then(setDaily).catch(() => {});
    api('/tournaments').then(setTours).catch(() => {});
    api('/leaderboard/top').then(setTop).catch(() => {});
  }, []);

  const requireLogin = () => {
    if (!me) { toast.push({ text: 'Create a free account or sign in to play online.' }); nav('/login'); return false; }
    return true;
  };

  const quickPair = async (initialTime: number, increment: number) => {
    if (!requireLogin()) return;
    const key = `${initialTime}+${increment}`;
    if (waiting === key) {
      const mine = seeks.find((s) => s.userId === me!.id);
      if (mine) getSocket().emit('seek:cancel', { id: mine.id });
      setWaiting(null);
      return;
    }
    const mine = seeks.find((s) => s.userId === me!.id);
    if (mine) getSocket().emit('seek:cancel', { id: mine.id });
    const r = await emitAck('seek:create', { initialTime, increment, rated: true, color: 'random' });
    if (r?.error) toast.push({ text: r.error, kind: 'error' });
    else if (r?.seekId) setWaiting(key);
  };

  const accept = async (s: Seek) => {
    if (!requireLogin()) return;
    if (s.userId === me!.id) { getSocket().emit('seek:cancel', { id: s.id }); return; }
    const r = await emitAck('seek:accept', { id: s.id });
    if (r?.error) toast.push({ text: r.error, kind: 'error' });
  };

  return (
    <>
      <section className="hero">
        <div className="card glow">
          <span className="badge">Free forever {'\u00B7'} No ads {'\u00B7'} Open source</span>
          <h1 style={{ marginTop: 12 }}>Welcome to <span className="accent">{brand.name}</span></h1>
          <p className="hero-lead">{brand.tagline} Play real opponents, climb the leaderboard, solve daily puzzles and analyse every game with Stockfish 17.</p>
          <h3 className="mt">Quick pairing</h3>
          <div className="pool-grid">
            {TIME_CONTROLS.map(([i, inc]) => (
              <button key={`${i}+${inc}`} className={`pool ${waiting === `${i}+${inc}` ? 'waiting' : ''}`} onClick={() => quickPair(i, inc)}>
                <div className="tc">{tcLabel(i, inc)}</div>
                <div className="pf">{waiting === `${i}+${inc}` ? 'Searching... (click to cancel)' : PERF_NAMES[perfOf(i, inc)]}</div>
              </button>
            ))}
            <button className="pool" onClick={() => requireLogin() && setModal('custom')}>
              <div className="tc">Custom</div><div className="pf">Your own rules</div>
            </button>
          </div>
          <div className="row mt">
            <button className="btn btn-primary" onClick={() => requireLogin() && setModal('friend')}>{'\u2694'} Challenge a friend</button>
            <Link className="btn" to="/computer">{'\u2699'} Play the computer</Link>
            <Link className="btn" to="/tournaments">{'\u{1F3C6}'} Tournaments</Link>
          </div>
        </div>

        <div className="card">
          <div className="card-title">
            <h2>Lobby</h2>
            {stats && <small>{stats.online} online {'\u00B7'} {stats.playing} games in play</small>}
          </div>
          <div className="table-wrap" style={{ maxHeight: 420, overflowY: 'auto' }}>
            <table className="table">
              <thead><tr><th>Player</th><th>Rating</th><th>Time</th><th>Mode</th></tr></thead>
              <tbody>
                {seeks.map((s) => (
                  <tr key={s.id} className={`clickable ${me?.id === s.userId ? 'me' : ''}`} onClick={() => accept(s)} title={me?.id === s.userId ? 'Click to cancel' : 'Click to play'}>
                    <td><b>{s.username}</b></td>
                    <td>{s.rating}</td>
                    <td>{tcLabel(s.initialTime, s.increment)} <small>{PERF_NAMES[s.perf]}</small></td>
                    <td>{s.rated ? 'Rated' : 'Casual'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!seeks.length && <div className="empty">No open games right now. Pick a time control on the left - other players will see your seek here.</div>}
          </div>
        </div>
      </section>

      <section className="grid grid-4 mb">
        {[
          { icon: '\u{1F9E9}', title: 'Daily puzzle', text: 'A fresh tactic every day, plus 5,000 rated puzzles.', to: '/puzzles/daily' },
          { icon: '\u{1F393}', title: 'Learn chess', text: 'Interactive lessons from piece moves to checkmates.', to: '/learn' },
          { icon: '\u{1F50D}', title: 'Analysis board', text: 'Stockfish 17 evaluation and full game reviews.', to: '/analysis' },
          { icon: '\u{1F4D6}', title: 'Opening explorer', text: '3,800 named openings with real game statistics.', to: '/explorer' },
        ].map((f) => (
          <Link key={f.to} to={f.to} className="card card-link">
            <div className="feature-icon">{f.icon}</div>
            <h3>{f.title}</h3>
            <p className="dim" style={{ margin: 0, fontSize: '0.9rem' }}>{f.text}</p>
          </Link>
        ))}
      </section>

      <section className="grid grid-3">
        <div className="card">
          <div className="card-title"><h2>Daily puzzle</h2><Link to="/puzzles/daily">Solve {'\u2192'}</Link></div>
          {daily ? (
            <Link to="/puzzles/daily" style={{ display: 'block' }}>
              <MiniBoard id="daily" fen={daily.fen} orientation={daily.fen.split(' ')[1] === 'w' ? 'black' : 'white'} />
              <p className="dim mt" style={{ marginBottom: 0 }}>Rating {daily.rating} {'\u00B7'} {daily.fen.split(' ')[1] === 'w' ? 'Black' : 'White'} to play</p>
            </Link>
          ) : <div className="spinner" />}
        </div>
        <div className="card">
          <div className="card-title"><h2>Tournaments</h2><Link to="/tournaments">All {'\u2192'}</Link></div>
          {tours && [...tours.started, ...tours.created].slice(0, 6).map((t: any) => (
            <Link key={t.id} to={`/tournament/${t.id}`} className="row-between" style={{ padding: '8px 0', borderBottom: '1px solid var(--border)', color: 'var(--text)' }}>
              <span><b>{t.name}</b><br /><small>{t.system === 'arena' ? 'Arena' : 'Swiss'} {'\u00B7'} {tcLabel(t.initialTime, t.increment)} {'\u00B7'} {t.nbPlayers} players</small></span>
              {t.status === 'started' ? <span className="badge badge-live">Live</span> : <small>{new Date(t.startsAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</small>}
            </Link>
          ))}
          {tours && !tours.started.length && !tours.created.length && <div className="empty">No upcoming tournaments. <Link to="/tournaments">Create one!</Link></div>}
        </div>
        <div className="card">
          <div className="card-title"><h2>Top players</h2><Link to="/leaderboard">Leaderboard {'\u2192'}</Link></div>
          {top && ['blitz', 'rapid', 'bullet'].map((p) => (
            <div key={p} className="mb">
              <small style={{ textTransform: 'uppercase', letterSpacing: '0.08em' }}>{PERF_NAMES[p]}</small>
              {top[p].length ? top[p].slice(0, 3).map((u: any, i: number) => (
                <div key={u.username} className="row-between"><Link to={`/@/${u.username}`}>{i + 1}. {u.username}</Link><b>{u.rating}{u.provisional ? '?' : ''}</b></div>
              )) : <div className="dim" style={{ fontSize: '0.85rem' }}>No rated games yet</div>}
            </div>
          ))}
        </div>
      </section>

      {live.length > 0 && (
        <section className="card mt">
          <div className="card-title"><h2>Live now</h2><Link to="/watch">Watch {'\u2192'}</Link></div>
          <div className="mini-boards">
            {live.slice(0, 6).map((g) => (
              <Link key={g.id} to={`/game/${g.id}`} className="mini-game">
                <div className="names"><span>{g.black.username}</span><small>{g.black.rating}</small></div>
                <MiniBoard id={`live-${g.id}`} fen={g.fen} />
                <div className="names"><span>{g.white.username}</span><small>{g.white.rating}</small></div>
              </Link>
            ))}
          </div>
        </section>
      )}

      {modal === 'custom' && <CustomGameModal onClose={() => setModal(null)} />}
      {modal === 'friend' && <FriendModal onClose={() => { setModal(null); if (params.get('friend')) setParams({}); }} />}
    </>
  );
}

function CustomGameModal({ onClose }: { onClose: () => void }) {
  const toast = useToast();
  const [initial, setInitial] = useState(300);
  const [inc, setInc] = useState(3);
  const [rated, setRated] = useState(true);
  const [color, setColor] = useState('random');
  const create = async () => {
    const r = await emitAck('seek:create', { initialTime: initial, increment: inc, rated, color });
    if (r?.error) return toast.push({ text: r.error, kind: 'error' });
    toast.push({ text: r.matched ? 'Opponent found!' : 'Your game is in the lobby. Waiting for an opponent...' });
    onClose();
  };
  return (
    <Modal title="Create a game" onClose={onClose}>
      <TimeControlPicker initial={initial} inc={inc} onChange={(a, b) => { setInitial(a); setInc(b); }} />
      <div className="field">
        <label>Mode</label>
        <div className="segmented"><button className={rated ? 'active' : ''} onClick={() => setRated(true)}>Rated</button><button className={!rated ? 'active' : ''} onClick={() => setRated(false)}>Casual</button></div>
      </div>
      <div className="field">
        <label>Your colour</label>
        <div className="segmented">{['white', 'random', 'black'].map((c) => <button key={c} className={color === c ? 'active' : ''} onClick={() => setColor(c)}>{c[0].toUpperCase() + c.slice(1)}</button>)}</div>
      </div>
      <button className="btn btn-primary btn-block btn-lg" onClick={create}>Create game</button>
    </Modal>
  );
}

export function FriendModal({ onClose, username }: { onClose: () => void; username?: string }) {
  const nav = useNavigate();
  const toast = useToast();
  const [initial, setInitial] = useState(600);
  const [inc, setInc] = useState(0);
  const [rated, setRated] = useState(false);
  const [color, setColor] = useState('random');
  const [user, setUser] = useState(username || '');
  const create = async () => {
    try {
      const c = await api('/challenges', { body: { initialTime: initial, increment: inc, rated, color, username: user.trim() || undefined } });
      nav(`/challenge/${c.id}`);
    } catch (e: any) { toast.push({ text: e.message, kind: 'error' }); }
  };
  return (
    <Modal title={username ? `Challenge ${username}` : 'Challenge a friend'} onClose={onClose}>
      <TimeControlPicker initial={initial} inc={inc} onChange={(a, b) => { setInitial(a); setInc(b); }} />
      <div className="field">
        <label>Mode</label>
        <div className="segmented"><button className={!rated ? 'active' : ''} onClick={() => setRated(false)}>Casual</button><button className={rated ? 'active' : ''} onClick={() => setRated(true)}>Rated</button></div>
      </div>
      <div className="field">
        <label>Your colour</label>
        <div className="segmented">{['white', 'random', 'black'].map((c) => <button key={c} className={color === c ? 'active' : ''} onClick={() => setColor(c)}>{c[0].toUpperCase() + c.slice(1)}</button>)}</div>
      </div>
      {!username && (
        <div className="field">
          <label>Username (optional - leave empty to get a shareable invitation link)</label>
          <input value={user} onChange={(e) => setUser(e.target.value)} placeholder="e.g. magnus_fan" />
        </div>
      )}
      <button className="btn btn-primary btn-block btn-lg" onClick={create}>{user ? 'Send challenge' : 'Create invitation link'}</button>
    </Modal>
  );
}
