import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { useToast } from '../lib/toast';
import Modal from '../components/Modal';
import Chat from '../components/Chat';

export default function Teams() {
  const { me } = useAuth();
  const nav = useNavigate();
  const toast = useToast();
  const [teams, setTeams] = useState<any[] | null>(null);
  const [q, setQ] = useState('');
  const [creating, setCreating] = useState(false);
  const [f, setF] = useState({ name: '', description: '', open: true });
  useEffect(() => {
    const t = setTimeout(() => api(`/teams?q=${encodeURIComponent(q)}`).then(setTeams).catch(() => setTeams([])), 200);
    return () => clearTimeout(t);
  }, [q]);
  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    try { const r = await api('/teams', { method: 'POST', body: f }); nav(`/team/${r.slug}`); }
    catch (err: any) { toast.push({ text: err.message, kind: 'error' }); }
  };
  return (
    <div className="container">
      <div className="row-between mb">
        <h1 style={{ margin: 0 }}>Teams and clubs</h1>
        {me && <button className="btn btn-primary" onClick={() => setCreating(true)}>+ New team</button>}
      </div>
      <input className="mb" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search teams" />
      {!teams ? <div className="spinner" /> : !teams.length ? <div className="card empty">No teams found.{me ? ' Create the first one.' : ''}</div> : (
        <div className="grid grid-3">
          {teams.map((t) => (
            <Link key={t.id} to={`/team/${t.slug}`} className="card card-link">
              <div className="row-between"><h3 style={{ margin: 0 }}>{t.name}</h3>{t.mine && <span className="badge badge-ok">Member</span>}</div>
              <p className="dim" style={{ margin: '6px 0', fontSize: '0.9rem', overflow: 'hidden', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical' }}>{t.description || 'No description'}</p>
              <small>{t.members} members {'\u00B7'} {t.open ? 'Open to everyone' : 'Approval needed'}</small>
            </Link>
          ))}
        </div>
      )}
      {creating && (
        <Modal title="Create a team" onClose={() => setCreating(false)}>
          <form className="stack" onSubmit={create}>
            <div className="field"><label>Team name</label><input required minLength={3} maxLength={40} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></div>
            <div className="field"><label>Description</label><textarea rows={3} maxLength={1000} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></div>
            <label className="check"><input type="checkbox" checked={f.open} onChange={(e) => setF({ ...f, open: e.target.checked })} /> Anyone can join (otherwise you approve requests)</label>
            <button className="btn btn-primary">Create team</button>
          </form>
        </Modal>
      )}
    </div>
  );
}

export function TeamView() {
  const { slug } = useParams();
  const { me } = useAuth();
  const nav = useNavigate();
  const toast = useToast();
  const [t, setT] = useState<any>(null);
  const [error, setError] = useState('');
  const load = () => api(`/teams/${slug}`).then(setT).catch((e) => setError(e.message));
  useEffect(() => { load(); }, [slug]);
  const act = async (path: string, method = 'POST', msg?: string) => {
    try { const r = await api(path, { method }); if (msg) toast.push({ text: msg, kind: 'success' }); return r; }
    catch (e: any) { toast.push({ text: e.message, kind: 'error' }); }
    finally { load(); }
  };
  if (error) return <div className="card empty">{error}</div>;
  if (!t) return <div className="spinner" />;
  const member = t.myRole === 'member' || t.myRole === 'leader';
  const leader = t.myRole === 'leader';
  return (
    <div className="container">
      <div className="card">
        <div className="row-between" style={{ flexWrap: 'wrap', gap: 10 }}>
          <div>
            <h1 style={{ margin: 0 }}>{t.name}</h1>
            <p className="dim" style={{ margin: '4px 0' }}>{t.members.length} members {'\u00B7'} {t.open ? 'Open team' : 'Members need approval'} {'\u00B7'} since {new Date(t.createdAt).toLocaleDateString()}</p>
          </div>
          <div className="row" style={{ flexWrap: 'wrap' }}>
            {me && !t.myRole && <button className="btn btn-primary" onClick={async () => { const r = await act(`/teams/${slug}/join`); if (r?.role === 'pending') toast.push({ text: 'Request sent to the team leader.' }); }}>{t.open ? 'Join team' : 'Request to join'}</button>}
            {t.myRole === 'pending' && <span className="badge">Request pending</span>}
            {t.myRole === 'member' && <button className="btn" onClick={() => act(`/teams/${slug}/leave`)}>Leave team</button>}
            {leader && <Link className="btn" to={`/tournaments?team=${t.id}`}>Create team tournament</Link>}
            {leader && <button className="btn btn-danger" onClick={async () => { if (confirm('Delete this team for everyone?')) { await act(`/teams/${slug}`, 'DELETE'); nav('/teams'); } }}>Delete</button>}
            {!me && <Link className="btn btn-primary" to="/login">Sign in to join</Link>}
          </div>
        </div>
        {t.description && <p style={{ whiteSpace: 'pre-wrap', marginBottom: 0 }}>{t.description}</p>}
      </div>
      <div className="tour-layout mt">
        <div className="stack">
          {leader && t.pending.length > 0 && (
            <div className="card">
              <h3 style={{ marginTop: 0 }}>Join requests</h3>
              <ul className="list">{t.pending.map((p: any) => (
                <li key={p.id}><Link to={`/@/${p.username}`} style={{ flex: 1 }}>{p.username}</Link>
                  <button className="btn btn-primary btn-sm" onClick={() => act(`/teams/${slug}/members/${p.username}/approve`)}>Approve</button>
                  <button className="btn btn-sm" onClick={() => act(`/teams/${slug}/members/${p.username}/kick`)}>Decline</button>
                </li>
              ))}</ul>
            </div>
          )}
          <div className="card">
            <h3 style={{ marginTop: 0 }}>Members</h3>
            <ul className="list">{t.members.map((m: any) => (
              <li key={m.id}>
                <span className={`dot ${m.online ? 'on' : ''}`} />
                <Link to={`/@/${m.username}`} style={{ flex: 1 }}>{m.username}</Link>
                {m.role === 'leader' && <span className="badge">Leader</span>}
                {m.playingGameId && <Link className="badge badge-live" to={`/game/${m.playingGameId}`}>Playing</Link>}
                {leader && m.role !== 'leader' && <button className="btn btn-ghost btn-sm" onClick={() => confirm(`Remove ${m.username}?`) && act(`/teams/${slug}/members/${m.username}/kick`)}>Remove</button>}
              </li>
            ))}</ul>
          </div>
          <div className="card">
            <h3 style={{ marginTop: 0 }}>Team tournaments</h3>
            {t.tournaments.length ? <ul className="list">{t.tournaments.map((x: any) => (
              <li key={x.id}><Link to={`/tournament/${x.id}`} style={{ flex: 1 }}>{x.name}</Link><small>{x.system} {'\u00B7'} {x.status === 'created' ? new Date(x.startsAt).toLocaleString() : x.status}</small></li>
            ))}</ul> : <div className="empty">No team tournaments yet.</div>}
          </div>
        </div>
        <div>{member ? <Chat room={`team:${t.id}`} title="Team chat" /> : <div className="card dim">Join the team to use the team chat.</div>}</div>
      </div>
    </div>
  );
}
