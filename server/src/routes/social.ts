import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../db.js';
import { requireAuth, requireMod, findUserByName } from '../auth.js';
import { isOnline, emitToUser } from '../realtime/presence.js';
import { userInLiveGame } from '../game/manager.js';
import { canUseRoom } from '../realtime/socket.js';

export const socialRouter = Router();
const sel = { id: true, username: true } as const;
const withPresence = (u: { id: string; username: string }) => ({ ...u, online: isOnline(u.id), playingGameId: userInLiveGame(u.id)?.id || null });

/* ---------------- Friends ---------------- */

socialRouter.get('/friends', requireAuth, async (req, res) => {
  const me = req.user!.id;
  const rows = await prisma.friendship.findMany({
    where: { OR: [{ requesterId: me }, { addresseeId: me }] },
    include: { requester: { select: sel }, addressee: { select: sel } },
  });
  const friends = rows.filter((r) => r.status === 'accepted').map((r) => withPresence(r.requesterId === me ? r.addressee : r.requester));
  friends.sort((a, b) => Number(b.online) - Number(a.online) || a.username.localeCompare(b.username));
  res.json({
    friends,
    incoming: rows.filter((r) => r.status === 'pending' && r.addresseeId === me).map((r) => r.requester),
    outgoing: rows.filter((r) => r.status === 'pending' && r.requesterId === me).map((r) => r.addressee),
  });
});

socialRouter.post('/friends/:username', requireAuth, async (req, res) => {
  const other = await findUserByName(req.params.username);
  if (!other || other.id === req.user!.id) return res.status(400).json({ error: 'Player not found' });
  const blocked = await prisma.block.findUnique({ where: { blockerId_blockedId: { blockerId: other.id, blockedId: req.user!.id } } });
  if (blocked) return res.status(403).json({ error: 'You cannot add this player.' });
  const reverse = await prisma.friendship.findUnique({ where: { requesterId_addresseeId: { requesterId: other.id, addresseeId: req.user!.id } } });
  if (reverse) {
    // They already asked us: accept.
    await prisma.friendship.update({ where: { id: reverse.id }, data: { status: 'accepted' } });
    emitToUser(other.id, 'friend:accepted', { username: req.user!.username });
    return res.json({ status: 'friends' });
  }
  await prisma.friendship.upsert({
    where: { requesterId_addresseeId: { requesterId: req.user!.id, addresseeId: other.id } },
    update: {},
    create: { requesterId: req.user!.id, addresseeId: other.id },
  });
  emitToUser(other.id, 'friend:request', { username: req.user!.username });
  res.json({ status: 'requested' });
});

socialRouter.post('/friends/:username/accept', requireAuth, async (req, res) => {
  const other = await findUserByName(req.params.username);
  if (!other) return res.status(404).json({ error: 'Player not found' });
  const fr = await prisma.friendship.findUnique({ where: { requesterId_addresseeId: { requesterId: other.id, addresseeId: req.user!.id } } });
  if (!fr) return res.status(404).json({ error: 'No friend request from this player' });
  await prisma.friendship.update({ where: { id: fr.id }, data: { status: 'accepted' } });
  emitToUser(other.id, 'friend:accepted', { username: req.user!.username });
  res.json({ status: 'friends' });
});

socialRouter.delete('/friends/:username', requireAuth, async (req, res) => {
  const other = await findUserByName(req.params.username);
  if (!other) return res.status(404).json({ error: 'Player not found' });
  await prisma.friendship.deleteMany({
    where: { OR: [{ requesterId: req.user!.id, addresseeId: other.id }, { requesterId: other.id, addresseeId: req.user!.id }] },
  });
  res.json({ status: 'none' });
});

/* ---------------- Follow ---------------- */

socialRouter.post('/follow/:username', requireAuth, async (req, res) => {
  const other = await findUserByName(req.params.username);
  if (!other || other.id === req.user!.id) return res.status(400).json({ error: 'Player not found' });
  await prisma.follow.upsert({
    where: { followerId_followingId: { followerId: req.user!.id, followingId: other.id } },
    update: {},
    create: { followerId: req.user!.id, followingId: other.id },
  });
  res.json({ following: true });
});

socialRouter.delete('/follow/:username', requireAuth, async (req, res) => {
  const other = await findUserByName(req.params.username);
  if (!other) return res.status(404).json({ error: 'Player not found' });
  await prisma.follow.deleteMany({ where: { followerId: req.user!.id, followingId: other.id } });
  res.json({ following: false });
});

socialRouter.get('/following', requireAuth, async (req, res) => {
  const rows = await prisma.follow.findMany({ where: { followerId: req.user!.id }, include: { following: { select: sel } } });
  res.json(rows.map((r) => withPresence(r.following)));
});

socialRouter.get('/followers', requireAuth, async (req, res) => {
  const rows = await prisma.follow.findMany({ where: { followingId: req.user!.id }, include: { follower: { select: sel } } });
  res.json(rows.map((r) => withPresence(r.follower)));
});

/* ---------------- Block ---------------- */

socialRouter.get('/blocks', requireAuth, async (req, res) => {
  const rows = await prisma.block.findMany({ where: { blockerId: req.user!.id }, include: { blocked: { select: sel } } });
  res.json(rows.map((r) => r.blocked));
});

socialRouter.post('/block/:username', requireAuth, async (req, res) => {
  const other = await findUserByName(req.params.username);
  if (!other || other.id === req.user!.id) return res.status(400).json({ error: 'Player not found' });
  await prisma.block.upsert({
    where: { blockerId_blockedId: { blockerId: req.user!.id, blockedId: other.id } },
    update: {},
    create: { blockerId: req.user!.id, blockedId: other.id },
  });
  await prisma.friendship.deleteMany({
    where: { OR: [{ requesterId: req.user!.id, addresseeId: other.id }, { requesterId: other.id, addresseeId: req.user!.id }] },
  });
  await prisma.follow.deleteMany({ where: { followerId: other.id, followingId: req.user!.id } });
  res.json({ blocked: true });
});

socialRouter.delete('/block/:username', requireAuth, async (req, res) => {
  const other = await findUserByName(req.params.username);
  if (!other) return res.status(404).json({ error: 'Player not found' });
  await prisma.block.deleteMany({ where: { blockerId: req.user!.id, blockedId: other.id } });
  res.json({ blocked: false });
});

/* ---------------- Teams ---------------- */

const TeamSchema = z.object({ name: z.string().trim().min(3).max(40), description: z.string().max(1000).default(''), open: z.boolean().default(true) });
const slugify = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'team';

socialRouter.get('/teams', async (req, res) => {
  const q = String(req.query.q || '').trim();
  const teams = await prisma.team.findMany({
    where: q ? { name: { contains: q, mode: 'insensitive' } } : {},
    include: { _count: { select: { members: { where: { role: { not: 'pending' } } } } } },
    orderBy: { createdAt: 'desc' },
    take: 50,
  });
  let mine: string[] = [];
  if (req.user) mine = (await prisma.teamMember.findMany({ where: { userId: req.user.id, role: { not: 'pending' } } })).map((m) => m.teamId);
  res.json(teams.map((t) => ({ id: t.id, name: t.name, slug: t.slug, description: t.description, open: t.open, members: t._count.members, mine: mine.includes(t.id) })));
});

socialRouter.post('/teams', requireAuth, async (req, res) => {
  const parsed = TeamSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0].message });
  let slug = slugify(parsed.data.name);
  if (await prisma.team.findUnique({ where: { slug } })) slug = `${slug}-${Math.random().toString(36).slice(2, 6)}`;
  const t = await prisma.team.create({
    data: { ...parsed.data, slug, leaderId: req.user!.id, members: { create: { userId: req.user!.id, role: 'leader' } } },
  });
  res.json({ slug: t.slug });
});

socialRouter.get('/teams/:slug', async (req, res) => {
  const t = await prisma.team.findUnique({
    where: { slug: req.params.slug },
    include: { members: { include: { user: { select: sel } }, orderBy: { joinedAt: 'asc' } } },
  });
  if (!t) return res.status(404).json({ error: 'Team not found' });
  const me = req.user ? t.members.find((m) => m.userId === req.user!.id) : null;
  const tours = await prisma.tournament.findMany({ where: { teamId: t.id }, orderBy: { startsAt: 'desc' }, take: 10 });
  res.json({
    id: t.id, name: t.name, slug: t.slug, description: t.description, open: t.open, createdAt: t.createdAt,
    members: t.members.filter((m) => m.role !== 'pending').map((m) => ({ ...withPresence(m.user), role: m.role })),
    pending: me?.role === 'leader' ? t.members.filter((m) => m.role === 'pending').map((m) => m.user) : [],
    myRole: me?.role || null,
    tournaments: tours.map((x) => ({ id: x.id, name: x.name, status: x.status, system: x.system, startsAt: x.startsAt })),
  });
});

socialRouter.post('/teams/:slug/join', requireAuth, async (req, res) => {
  const t = await prisma.team.findUnique({ where: { slug: req.params.slug } });
  if (!t) return res.status(404).json({ error: 'Team not found' });
  const role = t.open ? 'member' : 'pending';
  await prisma.teamMember.upsert({ where: { teamId_userId: { teamId: t.id, userId: req.user!.id } }, update: {}, create: { teamId: t.id, userId: req.user!.id, role } });
  if (!t.open) emitToUser(t.leaderId, 'team:request', { team: t.name, username: req.user!.username });
  res.json({ role });
});

socialRouter.post('/teams/:slug/leave', requireAuth, async (req, res) => {
  const t = await prisma.team.findUnique({ where: { slug: req.params.slug } });
  if (!t) return res.status(404).json({ error: 'Team not found' });
  if (t.leaderId === req.user!.id) return res.status(400).json({ error: 'The leader cannot leave. Pass leadership or delete the team.' });
  await prisma.teamMember.deleteMany({ where: { teamId: t.id, userId: req.user!.id } });
  res.json({ ok: true });
});

socialRouter.post('/teams/:slug/members/:username/:action', requireAuth, async (req, res) => {
  const t = await prisma.team.findUnique({ where: { slug: req.params.slug } });
  if (!t) return res.status(404).json({ error: 'Team not found' });
  if (t.leaderId !== req.user!.id) return res.status(403).json({ error: 'Only the team leader can do this.' });
  const u = await findUserByName(req.params.username);
  if (!u || u.id === t.leaderId) return res.status(400).json({ error: 'Invalid player' });
  const where = { teamId_userId: { teamId: t.id, userId: u.id } };
  if (req.params.action === 'approve') await prisma.teamMember.update({ where, data: { role: 'member' } });
  else if (req.params.action === 'kick') await prisma.teamMember.delete({ where }).catch(() => {});
  else return res.status(400).json({ error: 'Unknown action' });
  res.json({ ok: true });
});

socialRouter.delete('/teams/:slug', requireAuth, async (req, res) => {
  const t = await prisma.team.findUnique({ where: { slug: req.params.slug } });
  if (!t) return res.status(404).json({ error: 'Team not found' });
  if (t.leaderId !== req.user!.id && req.user!.role !== 'admin') return res.status(403).json({ error: 'Only the team leader can delete it.' });
  await prisma.team.delete({ where: { id: t.id } });
  res.json({ ok: true });
});

/* ---------------- Chat history, reports and moderation ---------------- */

socialRouter.get('/chat/:room', requireAuth, async (req, res) => {
  const room = req.params.room;
  if (!(await canUseRoom(req.user!.id, room))) return res.status(403).json({ error: 'forbidden' });
  const msgs = await prisma.chatMessage.findMany({
    where: { room, deleted: false }, orderBy: { createdAt: 'desc' }, take: 60, include: { user: { select: sel } },
  });
  res.json(msgs.reverse().map((m) => ({ id: m.id, room: m.room, userId: m.userId, username: m.user.username, text: m.text, createdAt: m.createdAt })));
});

socialRouter.post('/reports', requireAuth, async (req, res) => {
  const other = await findUserByName(String(req.body?.username || ''));
  if (!other) return res.status(404).json({ error: 'Player not found' });
  const reason = ['chat', 'cheat', 'other'].includes(req.body?.reason) ? req.body.reason : 'other';
  await prisma.report.create({
    data: { reporterId: req.user!.id, reportedId: other.id, reason, text: String(req.body?.text || '').slice(0, 1000), messageId: req.body?.messageId || null },
  });
  res.json({ ok: true });
});

socialRouter.get('/mod/reports', requireMod, async (_req, res) => {
  const reports = await prisma.report.findMany({
    where: { status: 'open' }, orderBy: { createdAt: 'desc' }, take: 100,
    include: { reporter: { select: sel }, reported: { select: { ...sel, chatBannedUntil: true } } },
  });
  const msgIds = reports.map((r) => r.messageId).filter(Boolean) as string[];
  const msgs = await prisma.chatMessage.findMany({ where: { id: { in: msgIds } } });
  const mm = new Map(msgs.map((m) => [m.id, m.text]));
  res.json(reports.map((r) => ({ ...r, messageText: r.messageId ? mm.get(r.messageId) : null })));
});

socialRouter.post('/mod/reports/:id/resolve', requireMod, async (req, res) => {
  await prisma.report.update({ where: { id: req.params.id }, data: { status: 'resolved' } });
  res.json({ ok: true });
});

socialRouter.post('/mod/users/:username/mute', requireMod, async (req, res) => {
  const u = await findUserByName(req.params.username);
  if (!u) return res.status(404).json({ error: 'Player not found' });
  const hours = Math.max(0, Math.min(24 * 365, Number(req.body?.hours) || 24));
  await prisma.user.update({ where: { id: u.id }, data: { chatBannedUntil: hours ? new Date(Date.now() + hours * 3600_000) : null } });
  if (req.body?.deleteMessages) await prisma.chatMessage.updateMany({ where: { userId: u.id }, data: { deleted: true } });
  res.json({ ok: true });
});
