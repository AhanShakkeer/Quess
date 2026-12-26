import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { useToast } from '../lib/toast';
import { PERF_ICONS, PERF_NAMES, tcLabel, timeAgo, END_REASONS } from '../lib/format';
import Modal from '../components/Modal';
import { FriendModal } from './Home';

const name = (p: any, g: any, color: 'white' | 'black') => p?.username || (g.aiColor === color ? `Stockfish level ${g.aiLevel}` : 'Anonymous');

export function GameRow({ g, username }: { g: any; username?: string }) {
  const meWhite = g.white?.username?.toLowerCase() === username?.toLowerCase();
  const meColor = username ? (meWhite ? 'white' : 'black') : null;
  const result = g.winner === null ? 'draw' : meColor ? (g.winner === meColor ? 'win' : 'loss') : null;
  const diff = meColor === 'white' ? g.whiteRatingDiff : meColor === 'black' ? g.blackRatingDiff : null;
  return (
    <li>
      <span title={PERF_NAMES[g.perf]}>{PERF_ICONS[g.perf] || '\u265F'}</span>
      <Link to={`/game/${g.id}`} style={{ flex: 1, minWidth: 0 }}>
        <div><b>{name(g.white, g, 'white')}</b>{g.whiteRating ? ` (${g.whiteRating})` : ''} vs <b>{name(g.black, g, 'black')}</b>{g.blackRating ? ` (${g.blackRating})` : ''}</div>
        <small>{tcLabel(g.initialTime, g.increment)} {'\u00B7'} {g.rated ? 'Rated' : 'Casual'} {'\u00B7'} {END_REASONS[g.endReason] || g.status}{g.opening ? ` ${'\u00B7'} ${g.opening}` : ''} {'\u00B7'} {timeAgo(g.endedAt || g.createdAt)}</small>
      </Link>
      <span style={{ textAlign: 'right' }}>
        {result ? <span className={`badge ${result === 'win' ? 'badge-ok' : result === 'loss' ? 'badge-live' : ''}`}>{result === 'win' ? 'Win' : result === 'loss' ? 'Loss' : 'Draw'}</span>
          : <b>{g.winner === 'white' ? '1-0' : g.winner === 'black' ? '0-1' : '\u00BD-\u00BD'}</b>}
        {diff ? <div className={diff > 0 ? 'up' : 'down'} style={{ fontSize: '0.8rem' }}>{diff > 0 ? '+' : ''}{diff}</div> : null}
      </span>
    </li>
  );
}

function RatingChart({ history }: { history: { perf: string; rating: number; createdAt: string }[] }) {
  const perfs = useMemo(() => [...new Set(history.map((h) => h.perf))], [history]);
  const [perf, setPerf] = useState(perfs[0]);
  useEffect(() => { if (!perfs.includes(perf)) setPerf(perfs[0]); }, [perfs]);
  const pts = history.filter((h) => h.perf === perf);
  if (!perfs.length) return null;
  const W = 600, H = 200, P = 28;
  const min = Math.min(...pts.map((p) => p.rating)) - 20;
  const max = Math.max(...pts.map((p) => p.rating)) + 20;
  const x = (i: number) => P + (pts.length <= 1 ? (W - 2 * P) / 2 : (i / (pts.length - 1)) * (W - 2 * P));
  const y = (r: number) => H - P - ((r - min) / (max - min || 1)) * (H - 2 * P);
  const d = pts.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.rating).toFixed(1)}`).join(' ');
  return (
    <div className="card">
      <div className="row-between mb" style={{ flexWrap: 'wrap', gap: 8 }}>
        <h3 style={{ margin: 0 }}>Rating history</h3>
        <div className="segmented">{perfs.map((p) => <button key={p} className={perf === p ? 'active' : ''} onClick={() => setPerf(p)}>{PERF_NAMES[p]}</button>)}</div>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} className="chart">
        {[min, (min + max) / 2, max].map((r) => (
          <g key={r}><line x1={P} x2={W - P} y1={y(r)} y2={y(r)} stroke="var(--border)" /><text x={2} y={y(r) + 4} fontSize="11" fill="var(--text-dim)">{Math.round(r)}</text></g>
        ))}
        <path d={d} fill="none" stroke="var(--accent)" strokeWidth="2.5" strokeLinejoin="round" />
        {pts.map((p, i) => <circle key={i} cx={x(i)} cy={y(p.rating)} r={pts.length > 60 ? 0 : 3} fill="var(--accent-2)"><title>{p.rating} {'\u00B7'} {new Date(p.createdAt).toLocaleDateString()}</title></circle>)}
      </svg>
    </div>
  );
}

export default function Profile() {
  const { username } = useParams();
  const { me } = useAuth();
  const toast = useToast();
  const [u, setU] = useState<any>(null);
  const [error, setError] = useState('');
  const [challenge, setChallenge] = useState(false);
  const [reporting, setReporting] = useState(false);
  const load = () => api(`/users/${username}`).then(setU).catch((e) => setError(e.message));
  useEffect(() => { setU(null); setError(''); load(); }, [username]);

  const act = async (path: string, method: string, msg?: string) => {
    try { await api(path, { method }); if (msg) toast.push({ text: msg, kind: 'success' }); load(); }
    catch (e: any) { toast.push({ text: e.message, kind: 'error' }); }
  };

  if (error) return <div className="card empty">{error}</div>;
  if (!u) return <div className="spinner" />;
  const isMe = me?.id === u.id;
  const rel = u.relation;
  if (isMe) u.online = true;
  const totalPerf = ['bullet', 'blitz', 'rapid', 'classical', 'puzzle'];

  return (
    <div className="container">
      <div className="card">
        <div className="profile-head">
          <div className="avatar">{u.username[0].toUpperCase()}</div>
          <div style={{ flex: 1, minWidth: 200 }}>
            <h1 style={{ margin: 0 }}>
              <span className={`dot ${u.online ? 'on' : ''}`} title={u.online ? 'Online' : 'Offline'} /> {u.username}
              {u.role !== 'user' && <span className="badge" style={{ marginLeft: 8 }}>{u.role === 'admin' ? 'Admin' : 'Moderator'}</span>}
            </h1>
            <p className="dim" style={{ margin: '4px 0' }}>
              {u.country && <>{u.country} {'\u00B7'} </>}Joined {new Date(u.createdAt).toLocaleDateString()} {'\u00B7'} {u.online ? 'Online now' : `Last seen ${timeAgo(u.lastSeenAt)}`} {'\u00B7'} {u.followers} followers {'\u00B7'} {u.following} following
            </p>
            {u.playingGameId && <Link className="badge badge-live" to={`/game/${u.playingGameId}`}>{'\u25CF'} Playing now - watch</Link>}
            {u.bio && <p style={{ whiteSpace: 'pre-wrap', marginBottom: 0 }}>{u.bio}</p>}
          </div>
          <div className="row" style={{ flexWrap: 'wrap' }}>
            {isMe && <Link className="btn" to="/settings">Edit profile</Link>}
            {me && !isMe && rel && !rel.blocked && <>
              <button className="btn btn-primary" onClick={() => setChallenge(true)}>Challenge</button>
              {rel.friend === 'none' && <button className="btn" onClick={() => act(`/friends/${u.username}`, 'POST', 'Friend request sent')}>Add friend</button>}
              {rel.friend === 'requested' && <button className="btn" onClick={() => act(`/friends/${u.username}`, 'DELETE')}>Cancel request</button>}
              {rel.friend === 'incoming' && <button className="btn btn-primary" onClick={() => act(`/friends/${u.username}/accept`, 'POST', 'You are now friends')}>Accept friend</button>}
              {rel.friend === 'friends' && <button className="btn" onClick={() => confirm(`Remove ${u.username} from friends?`) && act(`/friends/${u.username}`, 'DELETE')}>{'\u2713'} Friends</button>}
              <button className="btn" onClick={() => act(`/follow/${u.username}`, rel.following ? 'DELETE' : 'POST')}>{rel.following ? 'Unfollow' : 'Follow'}</button>
            </>}
            {me && !isMe && rel && <>
              <button className="btn btn-ghost" onClick={() => (rel.blocked ? act(`/block/${u.username}`, 'DELETE', 'Unblocked') : confirm(`Block ${u.username}? They will not be able to challenge you or message you.`) && act(`/block/${u.username}`, 'POST', 'Blocked'))}>{rel.blocked ? 'Unblock' : 'Block'}</button>
              <button className="btn btn-ghost" onClick={() => setReporting(true)}>Report</button>
            </>}
          </div>
        </div>
      </div>

      <div className="rating-cards mt">
        {totalPerf.map((p) => {
          const r = u.ratings[p];
          return (
            <Link key={p} to={`/leaderboard?perf=${p}`} className="rating-card" style={{ color: 'inherit', textDecoration: 'none' }}>
              <div className="p">{PERF_ICONS[p]} {PERF_NAMES[p]}</div>
              <div className="r">{r ? r.rating : 1500}{(!r || r.provisional) && <small>?</small>}</div>
              <small>{p === 'puzzle' ? `${u.puzzles.solved} solved ${'\u00B7'} ${u.puzzles.failed} failed` : r ? `${r.games} games ${'\u00B7'} ${r.wins}W ${r.draws}D ${r.losses}L` : 'No games yet'}</small>
            </Link>
          );
        })}
      </div>

      <div className="tour-layout mt">
        <div className="stack">
          <RatingChart history={u.history} />
          <div className="card">
            <div className="row-between mb">
              <h3 style={{ margin: 0 }}>Recent games</h3>
              <Link to={`/@/${u.username}/games`}>All {u.totalGames} games {'\u2192'}</Link>
            </div>
            {u.recent.length ? <ul className="list">{u.recent.map((g: any) => <GameRow key={g.id} g={g} username={u.username} />)}</ul> : <div className="empty">No games yet.</div>}
          </div>
        </div>
        <div className="stack">
          <div className="card">
            <h3 style={{ marginTop: 0 }}>Statistics</h3>
            <div className="grid grid-2">
              <div className="stat"><div className="n">{u.totalGames}</div><div className="l">Games</div></div>
              <div className="stat"><div className="n">{Object.values(u.ratings as Record<string, any>).filter((r: any) => r).reduce((s: number, r: any) => s + (r.wins || 0), 0) - (u.ratings.puzzle?.wins || 0)}</div><div className="l">Wins</div></div>
              <div className="stat"><div className="n">{u.puzzles.solved}</div><div className="l">Puzzles solved</div></div>
              <div className="stat"><div className="n">{u.followers}</div><div className="l">Followers</div></div>
            </div>
          </div>
          <div className="card">
            <h3 style={{ marginTop: 0 }}>Teams</h3>
            {u.teams.length ? <ul className="list">{u.teams.map((t: any) => <li key={t.slug}><Link to={`/team/${t.slug}`}>{t.name}</Link></li>)}</ul> : <div className="empty">Not in any team.</div>}
          </div>
        </div>
      </div>
      {challenge && <FriendModal username={u.username} onClose={() => setChallenge(false)} />}
      {reporting && <ReportModal username={u.username} onClose={() => setReporting(false)} />}
    </div>
  );
}

function ReportModal({ username, onClose }: { username: string; onClose: () => void }) {
  const toast = useToast();
  const [reason, setReason] = useState('chat');
  const [text, setText] = useState('');
  const send = async () => {
    try { await api('/reports', { method: 'POST', body: { username, reason, text } }); toast.push({ text: 'Thank you. A moderator will review your report.', kind: 'success' }); onClose(); }
    catch (e: any) { toast.push({ text: e.message, kind: 'error' }); }
  };
  return (
    <Modal title={`Report ${username}`} onClose={onClose}>
      <div className="stack">
        <div className="field"><label>Reason</label>
          <select value={reason} onChange={(e) => setReason(e.target.value)}>
            <option value="chat">Abusive chat or harassment</option>
            <option value="cheat">Cheating (using an engine)</option>
            <option value="other">Other</option>
          </select>
        </div>
        <div className="field"><label>Details</label><textarea rows={4} maxLength={1000} value={text} onChange={(e) => setText(e.target.value)} placeholder="Links to games, what happened..." /></div>
        <button className="btn btn-primary" onClick={send}>Send report</button>
      </div>
    </Modal>
  );
}

export function ProfileGames() {
  const { username } = useParams();
  const [filter, setFilter] = useState('all');
  const [page, setPage] = useState(1);
  const [data, setData] = useState<any>(null);
  useEffect(() => { setData(null); api(`/users/${username}/games?page=${page}&filter=${filter}`).then(setData).catch(() => {}); }, [username, page, filter]);
  return (
    <div className="container">
      <p><Link to={`/@/${username}`}>{'\u2190'} {username}</Link></p>
      <h1>Games of {username}</h1>
      <div className="segmented mb">
        {['all', 'rated', 'bullet', 'blitz', 'rapid', 'classical', 'computer'].map((f) => (
          <button key={f} className={filter === f ? 'active' : ''} onClick={() => { setFilter(f); setPage(1); }}>{f[0].toUpperCase() + f.slice(1)}</button>
        ))}
      </div>
      <div className="card">
        {!data ? <div className="spinner" /> : !data.games.length ? <div className="empty">No games found.</div> : (
          <ul className="list">{data.games.map((g: any) => <GameRow key={g.id} g={g} username={username} />)}</ul>
        )}
        {data && data.pages > 1 && (
          <div className="row mt" style={{ justifyContent: 'center' }}>
            <button className="btn btn-sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>{'\u2190'} Newer</button>
            <small>Page {page} / {data.pages} ({data.total} games)</small>
            <button className="btn btn-sm" disabled={page >= data.pages} onClick={() => setPage(page + 1)}>Older {'\u2192'}</button>
          </div>
        )}
      </div>
    </div>
  );
}
