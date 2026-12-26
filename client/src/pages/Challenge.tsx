import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { getSocket } from '../lib/socket';
import { useToast } from '../lib/toast';
import { PERF_NAMES, tcLabel } from '../lib/format';

export default function ChallengePage() {
  const { id } = useParams();
  const { me, loading } = useAuth();
  const nav = useNavigate();
  const toast = useToast();
  const [c, setC] = useState<any>(null);
  const [err, setErr] = useState('');
  const url = `${window.location.origin}/challenge/${id}`;

  useEffect(() => {
    let active = true;
    const load = () => api(`/challenges/${id}`).then((x) => {
      if (!active) return;
      setC(x);
      if (x.status === 'accepted' && x.gameId) nav(`/game/${x.gameId}`);
    }).catch((e) => setErr(e.message));
    load();
    const t = setInterval(load, 4000);
    const s = getSocket();
    const onAcc = (d: any) => d.id === id && nav(`/game/${d.gameId}`);
    s.on('challenge:accepted', onAcc);
    return () => { active = false; clearInterval(t); s.off('challenge:accepted', onAcc); };
  }, [id, nav]);

  if (err) return <div className="card center"><h2>{err}</h2><Link to="/">Home</Link></div>;
  if (!c || loading) return <div className="spinner" />;
  const mine = me && c.challenger?.id === me.id;
  const accept = async () => {
    try { const r = await api(`/challenges/${id}/accept`, { method: 'POST' }); nav(`/game/${r.gameId}`); } catch (e: any) { toast.push({ text: e.message, kind: 'error' }); }
  };
  const colorText = c.color === 'random' ? 'Random colours' : mine ? `You play ${c.color}` : `You play ${c.color === 'white' ? 'black' : 'white'}`;

  return (
    <div className="card glow" style={{ maxWidth: 560, margin: '20px auto' }}>
      <h1>{mine ? 'Challenge created' : `${c.challenger?.username} challenges you`}</h1>
      <p className="dim">{tcLabel(c.initialTime, c.increment)} {'\u00B7'} {PERF_NAMES[c.perf]} {'\u00B7'} {c.rated ? 'Rated' : 'Casual'} {'\u00B7'} {colorText}</p>
      {c.status !== 'pending' && <div className="feedback bad">This challenge was {c.status}.</div>}
      {c.status === 'pending' && mine && (
        <>
          {c.destUser ? <p>Waiting for <b>{c.destUser.username}</b> to accept...</p> : <p>Send this invitation link to a friend. The first person to open it and accept will play you.</p>}
          <div className="copy-box">
            <input readOnly value={url} onFocus={(e) => e.target.select()} aria-label="Invitation link" />
            <button className="btn btn-primary" onClick={() => { navigator.clipboard?.writeText(url); toast.push({ text: 'Link copied!', kind: 'success' }); }}>Copy</button>
          </div>
          <div className="spinner" />
          <p className="center dim">The game starts automatically when your friend accepts.</p>
          <button className="btn btn-block" onClick={async () => { await api(`/challenges/${id}/decline`, { method: 'POST' }); nav('/'); }}>Cancel challenge</button>
        </>
      )}
      {c.status === 'pending' && !mine && (
        me ? (
          <div className="row">
            <button className="btn btn-primary btn-lg" onClick={accept}>Accept challenge</button>
            <button className="btn btn-lg" onClick={async () => { await api(`/challenges/${id}/decline`, { method: 'POST' }); nav('/'); }}>Decline</button>
          </div>
        ) : (
          <div className="stack">
            <p>Create a free QUESS account (or sign in) to accept this challenge.</p>
            <div className="row">
              <Link className="btn btn-primary" to={`/register?next=/challenge/${id}`}>Sign up</Link>
              <Link className="btn" to={`/login?next=/challenge/${id}`}>Sign in</Link>
            </div>
          </div>
        )
      )}
    </div>
  );
}
