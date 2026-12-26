import { Router } from 'express';
import bcrypt from 'bcryptjs';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { prisma } from '../db.js';
import { config } from '../config.js';
import { setAuthCookie, requireAuth } from '../auth.js';
import { ALL_PERFS } from '../util/perf.js';

export const authRouter = Router();

const limiter = rateLimit({ windowMs: 15 * 60_000, limit: 30, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many attempts. Try again in a few minutes.' } });

const RegisterSchema = z.object({
  username: z.string().trim().min(2).max(20).regex(/^[a-zA-Z0-9_-]+$/, 'Use only letters, numbers, _ and -'),
  email: z.string().trim().toLowerCase().email().max(120),
  password: z.string().min(8, 'Password must be at least 8 characters').max(200),
  theme: z.string().optional(),
});

const THEMES = ['purple', 'orange', 'wallpaper', 'black', 'white'];

export async function meResponse(userId: string) {
  const u = await prisma.user.findUnique({ where: { id: userId }, include: { settings: true, ratings: true } });
  if (!u) return null;
  return {
    id: u.id, username: u.username, email: u.email, role: u.role, bio: u.bio, country: u.country, createdAt: u.createdAt,
    settings: u.settings,
    ratings: Object.fromEntries(u.ratings.map((r) => [r.perf, { rating: Math.round(r.rating), rd: Math.round(r.rd), games: r.games, provisional: r.rd > 110 }])),
  };
}

authRouter.post('/register', limiter, async (req, res) => {
  const parsed = RegisterSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0].message });
  const { username, email, password, theme } = parsed.data;
  const lower = username.toLowerCase();
  const exists = await prisma.user.findFirst({ where: { OR: [{ usernameLower: lower }, { email }] } });
  if (exists) return res.status(409).json({ error: exists.usernameLower === lower ? 'That username is taken.' : 'That email is already registered.' });
  const isFirst = (await prisma.user.count()) === 0;
  const role = lower === config.adminUsername || isFirst ? 'admin' : 'user';
  const user = await prisma.user.create({
    data: {
      username, usernameLower: lower, email, role,
      passwordHash: await bcrypt.hash(password, 11),
      settings: { create: { theme: theme && THEMES.includes(theme) ? theme : 'purple' } },
      ratings: { create: ALL_PERFS.map((perf) => ({ perf })) },
    },
  });
  setAuthCookie(res, { id: user.id, username: user.username, role: user.role });
  res.json(await meResponse(user.id));
});

authRouter.post('/login', limiter, async (req, res) => {
  const login = String(req.body?.login || req.body?.username || '').trim().toLowerCase();
  const password = String(req.body?.password || '');
  const user = await prisma.user.findFirst({ where: { OR: [{ usernameLower: login }, { email: login }] } });
  if (!user || !(await bcrypt.compare(password, user.passwordHash))) {
    return res.status(401).json({ error: 'Wrong username or password.' });
  }
  setAuthCookie(res, { id: user.id, username: user.username, role: user.role });
  res.json(await meResponse(user.id));
});

authRouter.post('/logout', (_req, res) => {
  res.clearCookie(config.cookieName, { path: '/' });
  res.json({ ok: true });
});

authRouter.get('/me', async (req, res) => {
  if (!req.user) return res.json(null);
  res.json(await meResponse(req.user.id));
});

authRouter.post('/password', requireAuth, async (req, res) => {
  const { current, next } = req.body || {};
  if (typeof next !== 'string' || next.length < 8) return res.status(400).json({ error: 'New password must be at least 8 characters.' });
  const user = await prisma.user.findUniqueOrThrow({ where: { id: req.user!.id } });
  if (!(await bcrypt.compare(String(current || ''), user.passwordHash))) return res.status(401).json({ error: 'Current password is wrong.' });
  await prisma.user.update({ where: { id: user.id }, data: { passwordHash: await bcrypt.hash(next, 11) } });
  res.json({ ok: true });
});

const SettingsSchema = z.object({
  theme: z.enum(['purple', 'orange', 'wallpaper', 'black', 'white']).optional(),
  boardPreset: z.string().max(30).optional(),
  boardLight: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  boardDark: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  showCoords: z.boolean().optional(),
  sound: z.boolean().optional(),
  chatEnabled: z.boolean().optional(),
  autoQueen: z.boolean().optional(),
  highlightMoves: z.boolean().optional(),
  animationMs: z.number().int().min(0).max(1000).optional(),
});

authRouter.put('/settings', requireAuth, async (req, res) => {
  const parsed = SettingsSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid settings' });
  const s = await prisma.settings.upsert({
    where: { userId: req.user!.id },
    update: parsed.data,
    create: { userId: req.user!.id, ...parsed.data },
  });
  res.json(s);
});

authRouter.put('/profile', requireAuth, async (req, res) => {
  const bio = String(req.body?.bio ?? '').slice(0, 400);
  const country = String(req.body?.country ?? '').slice(0, 40);
  await prisma.user.update({ where: { id: req.user!.id }, data: { bio, country } });
  res.json(await meResponse(req.user!.id));
});
