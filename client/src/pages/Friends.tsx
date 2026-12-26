import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { getSocket } from '../lib/socket';
import { useToast } from '../lib/toast';
import { FriendModal } from './Home';

interface P { id: string; username: string; online?: boolean; playingGameId?: string | null }

function PlayerLine({ p, children }: { p: P; children?: React.ReactNode }) {
  return (
    <li>
      <span className={`dot ${p.online ? 'on' : ''}`} title={p.online ? 'Online' : 'Offline'} />
      <Link to={`/@/${p.username}`} style={{ flex: 1 }}>{p.username}</Link>
      {p.playingGameId && <Link className="badge badge-live" to={`/game/${p.playingGameId}`}>Playing</Link>}
      {children}
    </li>
  );
}

export default function Friends() {
  const { me } = useAuth();
  const toast = useToast();
  const [data, setData] = useState<{ friends: P[]; incoming: P[]; outgoing: P[] } | null>(null);
  const [following, setFollowing] = useState<P[]>([]);
  const [followers, setFollowers] = useState<P[]>([]);
  const [blocks, setBlocks] = useState<P[]>([]);
  const [tab, setTab] = useState<'friends' | 'following' | 'followers' | 'blocked'>('friends');
  const [q, setQ] = useState('');
  const [results, setResults] = useState<P[]>([]);
  const [challenge, setChallenge] = useState<string | null>(null);

  const load = () => {
    api('/friends').then(setData).catch(() => {});
    api('/following').then(setFollowing).catch(() => {});
    api('/followers').then(setFollowers).catch(() => {});
    api('/blocks').then(setBlocks).catch(() => {});
  };
  useEffect(() => {
    if (!me) return;
    load();
    const s = getSocket();
    const onPresence = ({ userId, online }: { userId: string; online: boolean }) =>
      setData((d) => (d ? { ...d, friends: d.friends.map((f) => (f.id === userId ? { ...f, online } : f)) } : d));
    s.on('friend:presence', onPresence);
    s.on('friend:request', load);
    s.on('friend:accepted', load);
    return () => { s.off('friend:presence', onPresence); s.off('friend:request', load); s.off('friend:accepted', load); };
  }, [me]);

  useEffect(() => {
    if (!q.trim()) { setResults([]); return; }
    const t = setTimeout(() => api(`/users/search?q=${encodeURIComponent(q)}`).then(setResults).catch(() => {}), 250);
    return () => clearTimeout(t);
  }, [q]);

  const act = async (path: string, method: string, msg?: string) => {
    try { await api(path, { method }); if (msg) toast.push({ text: msg, kind: 'success' }); load(); }
    catch (e: any) { toast.push({ text: e.message, kind: 'error' }); }
  };

  if (!me) return <div className="card empty"><Link to="/login">Sign in</Link> to see your friends.</div>;
  const online = data?.friends.filter((f) => f.online).length || 0;

  return (
    <div className="container">
      <h1>Friends</h1>
      <div className="tour-layout">
        <div className="card">
          <div className="tabs">
            <button className={tab === 'friends' ? 'active' : ''} onClick={() => setTab('friends')}>Friends ({data?.friends.length || 0}{online ? `, ${online} online` : ''})</button>
            <button className={tab === 'following' ? 'active' : ''} onClick={() => setTab('following')}>Following ({following.length})</button>
            <button className={tab === 'followers' ? 'active' : ''} onClick={() => setTab('followers')}>Followers ({followers.length})</button>
            <button className={tab === 'blocked' ? 'active' : ''} onClick={() => setTab('blocked')}>Blocked ({blocks.length})</button>
          </div>
          {tab === 'friends' && (
            <>
              {!!data?.incoming.length && (
                <div className="mb">
                  <h3>Friend requests</h3>
                  <ul className="list">{data.incoming.map((p) => (
                    <PlayerLine key={p.id} p={p}>
                      <button className="btn btn-primary btn-sm" onClick={() => act(`/friends/${p.username}/accept`, 'POST', `You and ${p.username} are now friends`)}>Accept</button>
                      <button className="btn btn-sm" onClick={() => act(`/friends/${p.username}`, 'DELETE')}>Decline</button>
                    </PlayerLine>
                  ))}</ul>
                </div>
              )}
              {data?.friends.length ? (
                <ul className="list">{data.friends.map((p) => (
                  <PlayerLine key={p.id} p={p}>
                    <button className="btn btn-primary btn-sm" onClick={() => setChallenge(p.username)}>Challenge</button>
                  </PlayerLine>
                ))}</ul>
              ) : <div className="empty">No friends yet. Search for players on the right.</div>}
              {!!data?.outgoing.length && (
                <div className="mt">
                  <h3>Sent requests</h3>
                  <ul className="list">{data.outgoing.map((p) => (
                    <PlayerLine key={p.id} p={p}><button className="btn btn-sm" onClick={() => act(`/friends/${p.username}`, 'DELETE')}>Cancel</button></PlayerLine>
                  ))}</ul>
                </div>
              )}
            </>
          )}
          {tab === 'following' && (following.length ? <ul className="list">{following.map((p) => (
            <PlayerLine key={p.id} p={p}><button className="btn btn-sm" onClick={() => act(`/follow/${p.username}`, 'DELETE')}>Unfollow</button></PlayerLine>
          ))}</ul> : <div className="empty">You are not following anyone.</div>)}
          {tab === 'followers' && (followers.length ? <ul className="list">{followers.map((p) => <PlayerLine key={p.id} p={p} />)}</ul> : <div className="empty">No followers yet.</div>)}
          {tab === 'blocked' && (blocks.length ? <ul className="list">{blocks.map((p) => (
            <PlayerLine key={p.id} p={p}><button className="btn btn-sm" onClick={() => act(`/block/${p.username}`, 'DELETE', 'Unblocked')}>Unblock</button></PlayerLine>
          ))}</ul> : <div className="empty">You have not blocked anyone.</div>)}
        </div>
        <div className="card">
          <h3 style={{ marginTop: 0 }}>Find players</h3>
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search by username" />
          <ul className="list mt">
            {results.filter((r) => r.id !== me.id).map((p) => (
              <PlayerLine key={p.id} p={p}>
                <button className="btn btn-sm" onClick={() => act(`/friends/${p.username}`, 'POST', 'Friend request sent')}>Add</button>
                <button className="btn btn-sm" onClick={() => act(`/follow/${p.username}`, 'POST', `Following ${p.username}`)}>Follow</button>
              </PlayerLine>
            ))}
            {q && !results.length && <li className="dim">No players found.</li>}
          </ul>
        </div>
      </div>
      {challenge && <FriendModal username={challenge} onClose={() => setChallenge(null)} />}
    </div>
  );
}
