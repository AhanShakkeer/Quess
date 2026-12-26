import express from 'express';
import http from 'http';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import rateLimit from 'express-rate-limit';
import { config } from './config.js';
import { prisma } from './db.js';
import { optionalAuth } from './auth.js';
import { authRouter } from './routes/auth.js';
import { usersRouter } from './routes/users.js';
import { playRouter } from './routes/play.js';
import { tournamentsRouter } from './routes/tournaments.js';
import { socialRouter } from './routes/social.js';
import { setupSocket } from './realtime/socket.js';
import { restoreLiveGames } from './game/manager.js';
import { startTournamentLoop } from './tournament/manager.js';
import { ensureSeeded } from './seed.js';

const app = express();
app.set('trust proxy', 1);
app.use(
  helmet({
    contentSecurityPolicy: {
      useDefaults: true,
      directives: {
        'script-src': ["'self'", "'wasm-unsafe-eval'"],
        'worker-src': ["'self'", 'blob:'],
        'img-src': ["'self'", 'data:', 'blob:'],
        'style-src': ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
        'font-src': ["'self'", 'https://fonts.gstatic.com', 'data:'],
        'connect-src': ["'self'", 'ws:', 'wss:'],
      },
    },
    crossOriginEmbedderPolicy: false,
  }),
);
app.use(express.json({ limit: '200kb' }));
app.use(cookieParser());
app.use(optionalAuth);
app.use('/api', rateLimit({ windowMs: 60_000, limit: 600, standardHeaders: true, legacyHeaders: false }));

app.get('/api/health', (_req, res) => res.json({ ok: true, name: 'QUESS' }));
app.use('/api/auth', authRouter);
app.use('/api', usersRouter);
app.use('/api', playRouter);
app.use('/api', tournamentsRouter);
app.use('/api', socialRouter);
app.use('/api', (_req, res) => res.status(404).json({ error: 'Not found' }));

// Serve the built React app in production.
const clientDist = path.join(path.dirname(fileURLToPath(import.meta.url)), '../../client/dist');
if (fs.existsSync(clientDist)) {
  app.use(express.static(clientDist, { maxAge: '1h', index: false }));
  app.get('*', (_req, res) => res.sendFile(path.join(clientDist, 'index.html')));
}

app.use((err: any, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  console.error(err);
  res.status(500).json({ error: 'Something went wrong on the server.' });
});

const server = http.createServer(app);
setupSocket(server);

async function main() {
  await prisma.$connect();
  await ensureSeeded();
  await restoreLiveGames();
  startTournamentLoop();
  server.listen(config.port, () => console.log(`[QUESS] server running on http://localhost:${config.port}`));
}
main().catch((e) => {
  console.error('Failed to start QUESS:', e);
  process.exit(1);
});
