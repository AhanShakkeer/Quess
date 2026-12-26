import type { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { parse as parseCookie } from 'cookie';
import { config } from './config.js';
import { prisma } from './db.js';

export interface AuthUser { id: string; username: string; role: string }
declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express { interface Request { user?: AuthUser } }
}

export function signToken(u: AuthUser) {
  return jwt.sign({ sub: u.id, u: u.username, r: u.role }, config.jwtSecret, { expiresIn: '30d' });
}

export function verifyToken(token?: string): AuthUser | undefined {
  if (!token) return undefined;
  try {
    const p = jwt.verify(token, config.jwtSecret) as any;
    return { id: p.sub, username: p.u, role: p.r };
  } catch {
    return undefined;
  }
}

export function setAuthCookie(res: Response, u: AuthUser) {
  res.cookie(config.cookieName, signToken(u), {
    httpOnly: true,
    sameSite: 'lax',
    secure: config.isProd,
    maxAge: 30 * 24 * 3600 * 1000,
    path: '/',
  });
}

export function userFromCookieHeader(header?: string): AuthUser | undefined {
  if (!header) return undefined;
  return verifyToken(parseCookie(header)[config.cookieName]);
}

export function optionalAuth(req: Request, _res: Response, next: NextFunction) {
  req.user = verifyToken(req.cookies?.[config.cookieName]);
  next();
}

export function requireAuth(req: Request, res: Response, next: NextFunction) {
  if (!req.user) return res.status(401).json({ error: 'Please log in first.' });
  next();
}

export function requireMod(req: Request, res: Response, next: NextFunction) {
  if (!req.user || (req.user.role !== 'mod' && req.user.role !== 'admin')) return res.status(403).json({ error: 'Moderators only.' });
  next();
}

export async function findUserByName(name: string) {
  return prisma.user.findUnique({ where: { usernameLower: String(name).toLowerCase() } });
}
