# QUESS architecture

## What we learned from Lichess

[Lichess (lila)](https://github.com/lichess-org/lila) is the reference for a serious free chess server. Its main pieces:

- **lila**: the main web app, written in Scala 3 on the Play framework, with a MongoDB database.
- **lila-ws**: a separate WebSocket server, connected to lila through Redis, that keeps hundreds of thousands of live connections.
- **fishnet**: volunteers' computers running Stockfish for server-side analysis.
- **Elasticsearch** for search, and a TypeScript (snabbdom) front end with chessground and chessops.
- License: **GNU AGPL-3.0**. Any modified copy that is run publicly must publish its source.

That stack is excellent at Lichess's scale but heavy for one beginner with a $0 budget (Scala build tooling, MongoDB, Redis, a second service, analysis workers). QUESS keeps the same ideas and feature set but uses a simpler stack, and all its code is written from scratch. Only open data released as CC0 (puzzles, opening names, game statistics) comes from Lichess.

## Technology stack

| Layer | Choice | Why |
| --- | --- | --- |
| Language | TypeScript everywhere | One language for server and website, type-checked |
| Server | Node.js 20, Express 4 | Simple, free, huge community |
| Real time | Socket.IO 4 | WebSockets with automatic reconnect and rooms (game, lobby, tournament, chat) |
| Database | PostgreSQL via Prisma 6 | Free hosted options (Neon, Supabase), relational data (friends, teams, tournaments) fits SQL well |
| Chess rules | chess.js | Server validates every move; the client uses it for highlights |
| Auth | bcrypt password hashes, JWT in an httpOnly, SameSite cookie | No passwords stored, cookies not readable by scripts |
| Security | helmet (CSP), express-rate-limit, zod input validation, chat filter and rate limiting | Safe defaults |
| Website | React 18 + Vite 6 + React Router | Fast, popular, easy to learn |
| Board | react-chessboard | Drag and click moves, arrows, custom colours |
| Engine | Stockfish 17 WebAssembly in a Web Worker | Computer games and analysis run in the player's browser, so they cost nothing |
| Ratings | Glicko-2 (implemented in `server/src/util/glicko2.ts`) | Same system as Lichess |

## How a game works

1. A player creates a seek (`seek:create`) or clicks a quick-pairing button. The lobby (`server/src/game/lobby.ts`) matches compatible seeks instantly.
2. The game manager (`server/src/game/manager.ts`) creates the game in the database and keeps a live copy in memory with clocks.
3. Each move is sent as `game:move`. The server checks it is that player's turn and that the move is legal, updates the clock (with increment), saves it, and broadcasts the new state to the `game:<id>` room.
4. The game ends on checkmate, stalemate, repetition, 50-move rule, insufficient material, resignation, agreed draw, timeout or abort. Ratings are updated with Glicko-2 inside a database transaction.
5. If the server restarts, live games are reloaded from the database and continue.

## Tournaments

`server/src/tournament/manager.ts` runs a loop every 2 seconds:

- **Arena**: players who are present on the tournament page and not in a game are paired with someone of similar score. Win 2, draw 1, loss 0; after two wins in a row a player is "on fire" and earns double points; berserk halves your clock for a bonus point.
- **Swiss**: each round pairs players with equal or close scores who have not met; an odd player gets a bye (1 point). After the last round, ties are broken by Buchholz.

## Data model (main tables)

`User`, `Settings` (theme and board colours), `Rating` and `RatingHistory` (per category), `Game`, `Challenge` (invitation links), `Puzzle`, `PuzzleRound`, `DailyPuzzle`, `Tournament`, `TournamentPlayer`, `Friendship`, `Follow`, `Block`, `Team`, `TeamMember`, `ChatMessage`, `Report`, `ExplorerMove`. See `server/prisma/schema.prisma`.

## Development plan (what was built, in order)

1. Study lila's architecture and license; choose a $0, beginner-friendly stack.
2. Database schema, accounts and secure login, settings saved per account.
3. Real-time engine: lobby, matchmaking, legal moves, clocks, resign/draw/abort/rematch, invitation links, reconnect.
4. Ratings, leaderboards, game history and PGN export.
5. Tournaments: Arena and Swiss with live standings.
6. Learning: puzzles (daily, difficulty, themes, rating), lessons, practice, analysis board, game review, opening explorer.
7. Social: profiles, friends, online status, follow, block, report, teams, chat with safety controls, moderation.
8. Design: five themes, board customisation, responsive layout for phones and tablets.
9. Testing: an end-to-end script plays real games between test accounts over WebSockets; the UI was checked in a browser on desktop and mobile sizes.

## Scaling later

QUESS runs as one server process, which comfortably handles thousands of simultaneous players. When you outgrow it:

1. Add the Socket.IO Redis adapter (free Redis from Upstash) so several server instances share rooms.
2. Move the live-game state into Redis, or route each game to one instance.
3. Put a CDN (Cloudflare, free) in front for static files.
4. Add email (password reset, verification) through a free tier such as Resend or Brevo.
