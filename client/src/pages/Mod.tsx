import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { useToast } from '../lib/toast';
import { timeAgo } from '../lib/format';

export default function Mod() {
  const { me } = useAuth();
  const toast = useToast();
  const [reports, setReports] = useState<any[] | null>(null);
  const load = () => api('/mod/reports').then(setReports).catch((e) => { setReports([]); toast.push({ text: e.message, kind: 'error' }); });
  useEffect(() => { if (me && me.role !== 'user') load(); }, [me]);
  if (!me || me.role === 'user') return <div className="card empty">This page is only for moderators.</div>;
  const act = async (path: string, body?: any, msg?: string) => {
    try { await api(path, { method: 'POST', body }); if (msg) toast.push({ text: msg, kind: 'success' }); load(); }
    catch (e: any) { toast.push({ text: e.message, kind: 'error' }); }
  };
  return (
    <div className="container">
      <h1>Moderation</h1>
      <p className="dim">Open reports from players. Muting stops a player from chatting anywhere for the chosen time.</p>
      <div className="card">
        {!reports ? <div className="spinner" /> : !reports.length ? <div className="empty">No open reports. All quiet.</div> : (
          <ul className="list">
            {reports.map((r) => (
              <li key={r.id} style={{ flexWrap: 'wrap' }}>
                <div style={{ flex: 1, minWidth: 220 }}>
                  <div><span className="badge">{r.reason}</span> <Link to={`/@/${r.reported.username}`}><b>{r.reported.username}</b></Link> reported by <Link to={`/@/${r.reporter.username}`}>{r.reporter.username}</Link> <small>{timeAgo(r.createdAt)}</small></div>
                  {r.messageText && <div className="offer mt">Message: "{r.messageText}"</div>}
                  {r.text && <p style={{ margin: '6px 0 0', whiteSpace: 'pre-wrap' }}>{r.text}</p>}
                  {r.reported.chatBannedUntil && new Date(r.reported.chatBannedUntil) > new Date() && <small>Muted until {new Date(r.reported.chatBannedUntil).toLocaleString()}</small>}
                </div>
                <div className="row" style={{ flexWrap: 'wrap' }}>
                  <button className="btn btn-sm" onClick={() => act(`/mod/users/${r.reported.username}/mute`, { hours: 24 }, 'Muted for 24 hours')}>Mute 24h</button>
                  <button className="btn btn-sm" onClick={() => act(`/mod/users/${r.reported.username}/mute`, { hours: 24 * 7, deleteMessages: true }, 'Muted for 7 days, messages removed')}>Mute 7d + delete messages</button>
                  <button className="btn btn-sm btn-ghost" onClick={() => act(`/mod/users/${r.reported.username}/mute`, { hours: 0 }, 'Unmuted')}>Unmute</button>
                  <button className="btn btn-primary btn-sm" onClick={() => act(`/mod/reports/${r.id}/resolve`)}>Resolve</button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
