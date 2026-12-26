# QUESS

**Your move. Your quest.** QUESS is a free, open-source online chess platform inspired by [Lichess](https://github.com/lichess-org/lila), with its own code, name, design and identity.

Play real opponents, challenge friends with a link, fight Stockfish, join Arena and Swiss tournaments, solve puzzles, take lessons, analyse games and customise everything, all for $0.

## Features

| Area | What works |
| --- | --- |
| Play | Real-time games over WebSockets, lobby and quick pairing, legal-move checking on the server, clocks with increment, resign, draw offers, abort, rematch with colour swap, 30-second first-move rule, flagging on time, reconnect after refresh |
| Time controls | Bullet, Blitz, Rapid, Classical and custom (any minutes and increment) |
| Friends | Invitation links (single-use), direct challenges, friends list with online status, follow, block, report |
| Computer | Stockfish 17 running in the browser (WebAssembly), 8 levels (~800 to 2600+), takebacks, start from any position |
| Tournaments | Arena (2/1/0 points, "on fire" double points, berserk) and Swiss (score-based pairing without repeats, byes, Buchholz tie-break), live standings, countdowns, chat, team-only tournaments |
| Ratings | Glicko-2 ratings per category, updated after every rated game, rating history chart, leaderboards |
| Learning | Daily puzzle, 5,000+ real puzzles with 5 difficulty levels and themes, puzzle rating, interactive lessons, practice positions vs the engine |
| Analysis | Analysis board with eval bar and 3 engine lines, full game review (inaccuracies/mistakes/blunders, accuracy %, eval graph), opening names, opening explorer (strong-player games and QUESS games), PGN/FEN import and export |
| Social | Accounts, public profiles with stats, teams/clubs with leaders and join requests, team chat, game and tournament chat with word filter, link blocking, rate limits, mute and moderation panel |
| Design | 5 themes (Purple Gaming, Orange Gaming, Chess Wallpaper, Black, White) saved to your account, 8 board colour presets plus custom colours, works on desktop, tablet and mobile |

## Quick start (on your own computer)

You need two free things: **Node.js 20+** and a **PostgreSQL database**.

1. Install Node.js 20 or newer from [nodejs.org](https://nodejs.org) (choose "LTS").
2. Get a free PostgreSQL database: sign up at [neon.tech](https://neon.tech), create a project, and copy the connection string (it starts with `postgresql://`).
3. Download the code:
   ```bash
   git clone https://github.com/AhanShakkeer/Quess.git
   cd Quess
   ```
4. Create your settings file: copy `server/.env.example` to `server/.env`, then open `server/.env` and
   - paste your Neon connection string into `DATABASE_URL`
   - put a long random text in `JWT_SECRET` (run `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"` to make one)
   - optionally set `ADMIN_USERNAME` to the username you will register (it becomes the admin)
5. Install and prepare the database (creates the tables and loads puzzles and openings):
   ```bash
   npm install
   npm run db:setup
   ```
6. Start QUESS:
   ```bash
   npm run dev
   ```
7. Open **http://localhost:5173** in your browser. Register an account. To test multiplayer alone, open a second browser (or a private window), register a second account and click the same time control in both.

The first account ever registered becomes the admin automatically.

## Put it online for free

See [docs/SETUP.md](docs/SETUP.md) for step-by-step instructions using **Render** (free web service) and **Neon** (free database). In short:

- Build command: `npm install --include=dev && npm run build`
- Start command: `npm start`
- Environment variables: `DATABASE_URL`, `JWT_SECRET`, `NODE_ENV=production`

A ready-made [render.yaml](render.yaml) is included.

## Your own logo

1. Put your logo file in `client/public/brand/` (for example `client/public/brand/logo.png`).
2. Open `client/src/brand.ts` and change `logoUrl: null` to `logoUrl: '/brand/logo.png'`.
3. Replace `client/public/logo.svg` with your icon (used as the browser tab icon).

You can also change the name and tagline in `client/src/brand.ts`.

## Useful commands

| Command | What it does |
| --- | --- |
| `npm run dev` | Runs server (port 3000) and website (port 5173) with live reload |
| `npm run build` | Builds the website for production |
| `npm start` | Starts the production server (serves the built website on one port) |
| `npm run db:setup` | Creates database tables and loads puzzles |
| `npm test` | End-to-end test: creates players and plays real games over WebSockets (server must be running) |
| `npm run typecheck` | Checks all TypeScript code |

## Project structure

```
client/            React website (Vite + TypeScript)
  src/pages/       One file per page (Home, Game, Analysis, Puzzles, Tournaments...)
  src/components/  Board, clocks, chat, move list...
  src/lib/         API, sockets, themes, Stockfish engine, sounds
  public/engine/   Stockfish 17 WebAssembly
server/            Node.js server (Express + Socket.IO + Prisma)
  prisma/          Database schema
  src/game/        Live games, clocks, lobby, ratings
  src/tournament/  Arena and Swiss pairing
  src/routes/      REST API
  src/realtime/    WebSockets, presence, chat
  data/            Puzzles, openings and explorer data (CC0, from Lichess)
  tests/           End-to-end tests
docs/              Architecture and setup guides
```

More detail: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Credits and license

- Inspired by [Lichess (lila)](https://github.com/lichess-org/lila). QUESS is an independent project and is not affiliated with Lichess. No Lichess code is copied.
- Puzzles, opening names and explorer statistics: [Lichess open database](https://database.lichess.org) and [lichess-org/chess-openings](https://github.com/lichess-org/chess-openings), both CC0 (public domain).
- [Stockfish](https://stockfishchess.org) 17 (GPL-3.0) via [stockfish.js](https://github.com/nmrugg/stockfish.js); [chess.js](https://github.com/jhlywa/chess.js); [react-chessboard](https://github.com/Clariity/react-chessboard).

QUESS is free software under the [GNU AGPL-3.0](LICENSE). If you run a modified version publicly, you must share its source code.
