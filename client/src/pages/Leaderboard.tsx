import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api } from '../lib/api';
import { PERF_ICONS, PERF_NAMES } from '../lib/format';

export default function Leaderboard() {
  const [params, setParams] = useSearchParams();
  const perf = params.get('perf') || 'blitz';
  const [rows, setRows] = useState<any[] | null>(null);
  useEffect(() => { setRows(null); api(`/leaderboard?perf=${perf}`).then(setRows).catch(() => setRows([])); }, [perf]);
  return (
    <div className="container">
      <h1>Leaderboard</h1>
      <div className="segmented mb">
        {Object.keys(PERF_NAMES).map((p) => (
          <button key={p} className={perf === p ? 'active' : ''} onClick={() => setParams({ perf: p })}>{PERF_ICONS[p]} {PERF_NAMES[p]}</button>
        ))}
      </div>
      <div className="card">
        {!rows ? <div className="spinner" /> : !rows.length ? <div className="empty">Nobody has played {PERF_NAMES[perf]} yet. Be the first.</div> : (
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>#</th><th>Player</th><th>Rating</th><th>Games</th></tr></thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.userId}>
                    <td>{r.rank <= 3 ? ['\u{1F947}', '\u{1F948}', '\u{1F949}'][r.rank - 1] : r.rank}</td>
                    <td><span className={`dot ${r.online ? 'on' : ''}`} /> <Link to={`/@/${r.username}`}>{r.username}</Link></td>
                    <td><b>{r.rating}</b>{r.provisional && <span title="Provisional rating: not enough games yet">?</span>}</td>
                    <td>{r.games}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
      <p className="dim" style={{ fontSize: '0.85rem' }}>Ratings use the Glicko-2 system, like Lichess. A "?" means the rating is still provisional.</p>
    </div>
  );
}
