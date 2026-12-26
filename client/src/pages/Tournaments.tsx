import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { useToast } from '../lib/toast';
import { PERF_ICONS, tcLabel } from '../lib/format';
import Modal from '../components/Modal';
import TimeControlPicker from '../components/TimeControlPicker';

export function TourRow({ t }: { t: any }) {
  const starts = new Date(t.startsAt);
  return (
    <tr>
      <td>
        <Link to={`/tournament/${t.id}`}><b>{PERF_ICONS[t.perf]} {t.name}</b></Link>
        <div><small>{t.system === 'arena' ? `Arena ${'\u00B7'} ${t.durationMin} min` : `Swiss ${'\u00B7'} ${t.nbRounds} rounds`} {'\u00B7'} {t.rated ? 'Rated' : 'Casual'}{t.createdBy ? ` ${'\u00B7'} by ${t.createdBy.username}` : ''}</small></div>
      </td>
      <td>{tcLabel(t.initialTime, t.increment)}</td>
      <td className="hide-mobile">{t.status === 'finished' ? (t.winner ? <>{'\u{1F3C6}'} <Link to={`/@/${t.winner.username}`}>{t.winner.username}</Link></> : '-') : t.status === 'started' ? <span className="badge badge-live">Live</span> : starts.toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}</td>
      <td>{t.nbPlayers} {'\u{1F464}'}</td>
    </tr>
  );
}

function TourTable({ list, empty }: { list: any[]; empty: string }) {
  if (!list.length) return <div className="empty">{empty}</div>;
  return (
    <div className="table-wrap">
      <table className="table">
        <thead><tr><th>Tournament</th><th>Time</th><th className="hide-mobile">Status</th><th>Players</th></tr></thead>
        <tbody>{list.map((t) => <TourRow key={t.id} t={t} />)}</tbody>
      </table>
    </div>
  );
}

export default function Tournaments() {
  const { me } = useAuth();
  const [params] = useSearchParams();
  const [data, setData] = useState<any>(null);
  const [creating, setCreating] = useState(!!params.get('team'));
  const load = () => api('/tournaments').then(setData).catch(() => {});
  useEffect(() => { load(); const t = setInterval(load, 10000); return () => clearInterval(t); }, []);
  return (
    <div className="container">
      <div className="row-between mb">
        <h1 style={{ margin: 0 }}>Tournaments</h1>
        {me ? <button className="btn btn-primary" onClick={() => setCreating(true)}>+ Create a tournament</button> : <Link className="btn" to="/login">Sign in to create</Link>}
      </div>
      <p className="dim"><b>Arena</b>: play as many games as you can before time runs out; you are paired again right after each game. Wins give 2 points, draws 1, and after two wins in a row you are "on fire" and score double. <b>Swiss</b>: everyone plays the same number of rounds against opponents with a similar score.</p>
      {!data ? <div className="spinner" /> : (
        <div className="stack">
          <div className="card"><h2 className="card-title">Playing now</h2><TourTable list={data.started} empty="No tournaments are running right now." /></div>
          <div className="card"><h2 className="card-title">Starting soon</h2><TourTable list={data.created} empty="No upcoming tournaments. Create one." /></div>
          <div className="card"><h2 className="card-title">Finished</h2><TourTable list={data.finished} empty="No finished tournaments yet." /></div>
        </div>
      )}
      {creating && <CreateTournament teamId={params.get('team') || undefined} onClose={() => setCreating(false)} />}
    </div>
  );
}

function CreateTournament({ onClose, teamId }: { onClose: () => void; teamId?: string }) {
  const nav = useNavigate();
  const toast = useToast();
  const [f, setF] = useState({ name: '', system: 'arena', description: '', initialTime: 180, increment: 2, rated: true, startsInMinutes: 5, durationMin: 30, nbRounds: 5, roundInterval: 20 });
  const [busy, setBusy] = useState(false);
  const set = (k: string, v: any) => setF((x) => ({ ...x, [k]: v }));
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const r = await api('/tournaments', { method: 'POST', body: { ...f, name: f.name || 'QUESS Arena', teamId } });
      nav(`/tournament/${r.id}`);
    } catch (err: any) { toast.push({ text: err.message, kind: 'error' }); setBusy(false); }
  };
  return (
    <Modal title={teamId ? 'New team tournament' : 'New tournament'} onClose={onClose}>
      <form className="stack" onSubmit={submit}>
        <div className="field"><label>Name</label><input value={f.name} maxLength={40} onChange={(e) => set('name', e.target.value)} placeholder="Friday Night Blitz" /></div>
        <div className="field"><label>Format</label>
          <div className="segmented">{(['arena', 'swiss'] as const).map((s) => <button type="button" key={s} className={f.system === s ? 'active' : ''} onClick={() => set('system', s)}>{s === 'arena' ? 'Arena' : 'Swiss'}</button>)}</div>
        </div>
        <TimeControlPicker initial={f.initialTime} inc={f.increment} onChange={(i, n) => setF((x) => ({ ...x, initialTime: i, increment: n }))} />
        {f.system === 'arena' ? (
          <div className="field"><label>Duration: {f.durationMin} minutes</label><input type="range" min={10} max={180} step={5} value={f.durationMin} onChange={(e) => set('durationMin', Number(e.target.value))} /></div>
        ) : (
          <div className="grid grid-2">
            <div className="field"><label>Rounds: {f.nbRounds}</label><input type="range" min={2} max={11} value={f.nbRounds} onChange={(e) => set('nbRounds', Number(e.target.value))} /></div>
            <div className="field"><label>Break between rounds: {f.roundInterval}s</label><input type="range" min={10} max={300} step={10} value={f.roundInterval} onChange={(e) => set('roundInterval', Number(e.target.value))} /></div>
          </div>
        )}
        <div className="field"><label>Starts in</label>
          <select value={f.startsInMinutes} onChange={(e) => set('startsInMinutes', Number(e.target.value))}>
            {[1, 2, 5, 10, 15, 30, 60, 120, 1440].map((m) => <option key={m} value={m}>{m < 60 ? `${m} minutes` : m === 1440 ? '1 day' : `${m / 60} hour${m > 60 ? 's' : ''}`}</option>)}
          </select>
        </div>
        <label className="check"><input type="checkbox" checked={f.rated} onChange={(e) => set('rated', e.target.checked)} /> Rated (ratings change)</label>
        <div className="field"><label>Description (optional)</label><textarea rows={2} maxLength={500} value={f.description} onChange={(e) => set('description', e.target.value)} /></div>
        <button className="btn btn-primary btn-block" disabled={busy}>Create tournament</button>
      </form>
    </Modal>
  );
}
