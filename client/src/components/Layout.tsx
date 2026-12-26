import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../lib/auth';
import { getSocket } from '../lib/socket';
import { useToast } from '../lib/toast';
import { api } from '../lib/api';
import { sound } from '../lib/sound';
import { tcLabel } from '../lib/format';
import { brand } from '../brand';
import Logo from './Logo';

const MENU = [
  { label: 'Play', to: '/', items: [
    { to: '/', label: 'Play online', desc: 'Quick pairing & lobby' },
    { to: '/?friend=1', label: 'Challenge a friend', desc: 'Send an invitation link' },
    { to: '/computer', label: 'Play the computer', desc: '8 difficulty levels' },
    { to: '/tournaments', label: 'Tournaments', desc: 'Arena & Swiss' },
    { to: '/watch', label: 'Watch live games', desc: 'QUESS TV' },
  ] },
  { label: 'Puzzles', to: '/puzzles', items: [
    { to: '/puzzles/daily', label: 'Daily puzzle', desc: 'A new challenge every day' },
    { to: '/puzzles', label: 'Puzzle training', desc: 'Rated, by theme & difficulty' },
  ] },
  { label: 'Learn', to: '/learn', items: [
    { to: '/learn', label: 'Lessons & practice', desc: 'From basics to checkmates' },
    { to: '/analysis', label: 'Analysis board', desc: 'Stockfish 17 in your browser' },
    { to: '/explorer', label: 'Opening explorer', desc: 'Moves, stats & names' },
  ] },
  { label: 'Community', to: '/leaderboard', items: [
    { to: '/leaderboard', label: 'Leaderboard', desc: 'Top rated players' },
    { to: '/friends', label: 'Friends', desc: 'Online status & requests' },
    { to: '/teams', label: 'Teams & clubs', desc: 'Join or create a team' },
  ] },
];

export default function Layout() {
  const { me, logout, settings, updateSettings } = useAuth();
  const nav = useNavigate();
  const loc = useLocation();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(0);

  useEffect(() => setOpen(false), [loc.pathname, loc.search]);

  // Global real-time notifications.
  useEffect(() => {
    const s = getSocket();
    const onStart = ({ gameId, tournamentId }: any) => {
      if (window.location.pathname === `/game/${gameId}`) return;
      // Tournament games: jump in automatically when you're on the tournament page.
      if (tournamentId && !window.location.pathname.startsWith('/tournament/')) {
        sound.notify();
        toast.push({ text: 'Your tournament game has started!', actions: [{ label: 'Play now', primary: true, onClick: () => nav(`/game/${gameId}`) }] });
        return;
      }
      sound.start();
      nav(`/game/${gameId}`);
    };
    const onChallenge = (c: any) => {
      sound.notify();
      setPending((n) => n + 1);
      toast.push({
        text: `${c.challenger.username} challenges you: ${tcLabel(c.initialTime, c.increment)} ${c.rated ? 'rated' : 'casual'}`,
        actions: [
          { label: 'Decline', onClick: () => api(`/challenges/${c.id}/decline`, { method: 'POST' }) },
          { label: 'Accept', primary: true, onClick: async () => {
            try { const r = await api(`/challenges/${c.id}/accept`, { method: 'POST' }); nav(`/game/${r.gameId}`); } catch (e: any) { toast.push({ text: e.message, kind: 'error' }); }
          } },
        ],
      });
    };
    const onDeclined = (d: any) => toast.push({ text: `${d.by} declined your challenge.`, kind: 'error' });
    const onFriendReq = (d: any) => { sound.notify(); toast.push({ text: `${d.username} sent you a friend request.`, actions: [{ label: 'View', primary: true, onClick: () => nav('/friends') }] }); };
    const onFriendAcc = (d: any) => toast.push({ text: `${d.username} accepted your friend request.`, kind: 'success' });
    const onTeamReq = (d: any) => toast.push({ text: `${d.username} wants to join ${d.team}.` });
    s.on('game:start', onStart);
    s.on('challenge:new', onChallenge);
    s.on('challenge:declined', onDeclined);
    s.on('friend:request', onFriendReq);
    s.on('friend:accepted', onFriendAcc);
    s.on('team:request', onTeamReq);
    return () => {
      s.off('game:start', onStart); s.off('challenge:new', onChallenge); s.off('challenge:declined', onDeclined);
      s.off('friend:request', onFriendReq); s.off('friend:accepted', onFriendAcc); s.off('team:request', onTeamReq);
    };
  }, [nav, toast]);

  useEffect(() => {
    if (!me) return;
    Promise.all([api('/challenges'), api('/friends')])
      .then(([c, f]) => setPending(c.incoming.length + f.incoming.length))
      .catch(() => {});
  }, [me, loc.pathname]);

  const cycleTheme = () => {
    const order = ['purple', 'orange', 'wallpaper', 'black', 'white'];
    updateSettings({ theme: order[(order.indexOf(settings.theme) + 1) % order.length] });
  };

  return (
    <div className="app">
      <header className="nav">
        <div className="nav-inner">
          <button className="btn-icon burger" aria-label="Menu" onClick={() => setOpen(!open)}>{open ? '\u2715' : '\u2630'}</button>
          <Link to="/" className="brand"><Logo /><span className="brand-text">{brand.name}</span></Link>
          <nav className="nav-links" aria-label="Main">
            {MENU.map((m) => (
              <div className="nav-item" key={m.label}>
                <NavLink to={m.to} end={m.to === '/'} className="nav-link">{m.label}</NavLink>
                <div className="dropdown">
                  {m.items.map((i) => (
                    <Link key={i.to + i.label} to={i.to}>{i.label}<span className="dd-desc">{i.desc}</span></Link>
                  ))}
                </div>
              </div>
            ))}
          </nav>
          <div className="nav-right">
            <button className="btn-icon" title="Switch theme" aria-label="Switch theme" onClick={cycleTheme}>{'\u25D0'}</button>
            {me ? (
              <div className="nav-item">
                <button className="nav-link" style={{ position: 'relative' }}>
                  {me.username} {pending > 0 && <span className="notif-count">{pending}</span>}
                </button>
                <div className="dropdown right">
                  <Link to={`/@/${me.username}`}>Profile</Link>
                  <Link to={`/@/${me.username}/games`}>My games</Link>
                  <Link to="/friends">Friends {pending > 0 && <span className="badge">{pending} new</span>}</Link>
                  <Link to="/teams">Teams</Link>
                  <Link to="/settings">Settings & themes</Link>
                  {(me.role === 'admin' || me.role === 'mod') && <Link to="/mod">Moderation</Link>}
                  <button onClick={async () => { await logout(); nav('/'); }}>Sign out</button>
                </div>
              </div>
            ) : (
              <>
                <Link to="/login" className="btn btn-ghost btn-sm">Sign in</Link>
                <Link to="/register" className="btn btn-primary btn-sm">Sign up</Link>
              </>
            )}
          </div>
        </div>
      </header>
      <div className={`mobile-menu ${open ? 'open' : ''}`}>
        {MENU.map((m) => (
          <div key={m.label}>
            <h4>{m.label}</h4>
            {m.items.map((i) => <Link key={i.to + i.label} to={i.to}>{i.label}</Link>)}
          </div>
        ))}
        <h4>Account</h4>
        {me ? (
          <>
            <Link to={`/@/${me.username}`}>Profile</Link>
            <Link to="/settings">Settings & themes</Link>
          </>
        ) : (
          <>
            <Link to="/login">Sign in</Link>
            <Link to="/register">Create account</Link>
          </>
        )}
      </div>
      <main className="container">
        <Outlet />
      </main>
      <footer className="footer">
        <b>{brand.name}</b> {'\u00B7'} {brand.tagline} {'\u00B7'} Free & open source (AGPL-3.0) {'\u00B7'} <Link to="/about">About & credits</Link>
      </footer>
    </div>
  );
}
