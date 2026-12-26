import { Link } from 'react-router-dom';
import { brand } from '../brand';

export default function About() {
  return (
    <div className="container" style={{ maxWidth: 820 }}>
      <h1>About {brand.name}</h1>
      <div className="card stack">
        <p style={{ margin: 0 }}>{brand.name} is a free, open-source chess platform: play online, challenge friends, join Arena and Swiss tournaments, solve puzzles, take lessons and analyse your games with Stockfish. No ads, no paywalls.</p>
        <h3 style={{ margin: 0 }}>Fair play and safety</h3>
        <p style={{ margin: 0 }}>Chat is filtered for offensive words and links, rate-limited, and can be turned off in Settings. You can block or report any player, and moderators can mute abusive accounts. Using an engine during a game is not allowed.</p>
        <h3 style={{ margin: 0 }}>Credits</h3>
        <ul style={{ margin: 0, paddingLeft: 18 }}>
          <li>Inspired by <a href="https://lichess.org" target="_blank" rel="noreferrer">Lichess</a> (<a href="https://github.com/lichess-org/lila" target="_blank" rel="noreferrer">lila</a>), the best free chess site. {brand.name} is an independent project with its own code and is not affiliated with Lichess.</li>
          <li>Puzzles, opening names and explorer statistics come from the <a href="https://database.lichess.org" target="_blank" rel="noreferrer">Lichess open database</a> and <a href="https://github.com/lichess-org/chess-openings" target="_blank" rel="noreferrer">lichess-org/chess-openings</a>, released under CC0.</li>
          <li>Engine: <a href="https://stockfishchess.org" target="_blank" rel="noreferrer">Stockfish 17</a> (GPL-3.0), compiled to WebAssembly by <a href="https://github.com/nmrugg/stockfish.js" target="_blank" rel="noreferrer">stockfish.js</a>. It runs in your browser.</li>
          <li>Built with <a href="https://github.com/jhlywa/chess.js" target="_blank" rel="noreferrer">chess.js</a>, <a href="https://github.com/Clariity/react-chessboard" target="_blank" rel="noreferrer">react-chessboard</a>, React, Node.js, Socket.IO, Prisma and PostgreSQL.</li>
        </ul>
        <h3 style={{ margin: 0 }}>License</h3>
        <p style={{ margin: 0 }}>{brand.name} is free software under the GNU AGPL-3.0. Source code: <a href="https://github.com/AhanShakkeer/Quess" target="_blank" rel="noreferrer">github.com/AhanShakkeer/Quess</a>.</p>
        <p style={{ margin: 0 }}><Link to="/learn">New to chess? Start with the lessons {'\u2192'}</Link></p>
      </div>
    </div>
  );
}
