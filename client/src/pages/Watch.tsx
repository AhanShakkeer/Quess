import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../lib/api';
import { PERF_ICONS, tcLabel } from '../lib/format';
import MiniBoard from '../components/MiniBoard';

export default function Watch() {
  const [games, setGames] = useState<any[] | null>(null);
  useEffect(() => {
    const load = () => api('/games/live').then(setGames).catch(() => setGames([]));
    load();
    const t = setInterval(load, 5000);
    return () => clearInterval(t);
  }, []);
  return (
    <div className="container">
      <h1>Watch live games</h1>
      <p className="dim">The highest-rated games being played right now. Click a board to watch with live clocks.</p>
      {!games ? <div className="spinner" /> : !games.length ? <div className="card empty">Nobody is playing right now. <Link to="/">Start a game</Link></div> : (
        <div className="mini-boards">
          {games.map((g) => (
            <Link key={g.id} to={`/game/${g.id}`} className="mini-game card">
              <div className="names"><span>{g.black.username} ({g.black.rating})</span></div>
              <MiniBoard fen={g.fen} id={`w-${g.id}`} />
              <div className="names"><span>{g.white.username} ({g.white.rating})</span><span>{PERF_ICONS[g.perf]} {tcLabel(g.initialTime, g.increment)}</span></div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
