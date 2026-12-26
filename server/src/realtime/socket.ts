import type { Server as HttpServer } from 'http';
import { Server } from 'socket.io';
import { prisma } from '../db.js';
import { userFromCookieHeader } from '../auth.js';
import { setIO, userConnected, userDisconnected, onPresenceChange, emitToUser } from './presence.js';
import * as gm from '../game/manager.js';
import * as lobby from '../game/lobby.js';
import { cleanChat, chatRateOk } from '../util/chatFilter.js';

/** Who may read/write a chat room. Players only in game chat; participants in tournaments; members in teams. */
export async function canUseRoom(userId: string, room: string): Promise<boolean> {
  const [kind, id] = room.split(':');
  if (!id) return false;
  if (kind === 'game') {
    const live = gm.getLive(id);
    if (live) return live.white.id === userId || live.black.id === userId;
    const g = await prisma.game.findUnique({ where: { id }, select: { whiteId: true, blackId: true } });
    return !!g && (g.whiteId === userId || g.blackId === userId);
  }
  if (kind === 'tour') return !!(await prisma.tournament.findUnique({ where: { id } }));
  if (kind === 'team') {
    const m = await prisma.teamMember.findUnique({ where: { teamId_userId: { teamId: id, userId } } });
    return !!m && m.role !== 'pending';
  }
  return false;
}

export function setupSocket(http: HttpServer) {
  const io = new Server(http, { cors: { origin: true, credentials: true } });
  setIO(io);

  // Tell friends when someone comes online or goes offline.
  onPresenceChange(async (userId, online) => {
    if (!online) {
      lobby.removeUserSeeks(userId);
      void prisma.user.update({ where: { id: userId }, data: { lastSeenAt: new Date() } }).catch(() => {});
    }
    const fr = await prisma.friendship.findMany({
      where: { status: 'accepted', OR: [{ requesterId: userId }, { addresseeId: userId }] },
    });
    for (const f of fr) emitToUser(f.requesterId === userId ? f.addresseeId : f.requesterId, 'friend:presence', { userId, online });
  });

  io.on('connection', (socket) => {
    const user = userFromCookieHeader(socket.handshake.headers.cookie);
    socket.data.userId = user?.id;
    socket.data.username = user?.username;
    if (user) {
      socket.join(`user:${user.id}`);
      userConnected(user.id);
    }
    const needUser = (ack?: (r: any) => void) => {
      if (!user) { ack?.({ error: 'Please log in first.' }); return false; }
      return true;
    };

    socket.on('disconnect', () => { if (user) userDisconnected(user.id); });

    // ---- Lobby ----
    socket.on('lobby:join', () => {
      socket.join('lobby');
      socket.emit('lobby:seeks', lobby.listSeeks());
    });
    socket.on('lobby:leave', () => socket.leave('lobby'));
    socket.on('seek:create', async (data, ack) => {
      if (!needUser(ack)) return;
      ack?.(await lobby.createSeek(user!, data || {}));
    });
    socket.on('seek:accept', async (data, ack) => {
      if (!needUser(ack)) return;
      ack?.(await lobby.acceptSeek(user!, String(data?.id)));
    });
    socket.on('seek:cancel', (data) => { if (user) lobby.cancelSeek(user.id, String(data?.id)); });

    // ---- Games ----
    socket.on('game:join', async (data, ack) => {
      const id = String(data?.gameId || '');
      socket.join(`game:${id}`);
      const live = gm.getLive(id);
      ack?.(live ? gm.gameState(live) : null);
    });
    socket.on('game:leave', (data) => socket.leave(`game:${String(data?.gameId || '')}`));
    socket.on('game:move', async (data, ack) => {
      if (!needUser(ack)) return;
      ack?.(await gm.makeMove(String(data?.gameId), user!.id, String(data?.uci || '')));
    });
    socket.on('game:resign', (d) => user && gm.resign(String(d?.gameId), user.id));
    socket.on('game:abort', (d) => user && gm.abort(String(d?.gameId), user.id));
    socket.on('game:draw', (d) => user && gm.offerDraw(String(d?.gameId), user.id));
    socket.on('game:draw:decline', (d) => user && gm.declineDraw(String(d?.gameId), user.id));
    socket.on('game:berserk', (d) => user && gm.berserk(String(d?.gameId), user.id));
    socket.on('game:rematch', (d) => user && gm.offerRematch(String(d?.gameId), user.id));
    socket.on('game:rematch:decline', (d) => user && gm.declineRematch(String(d?.gameId), user.id));

    // ---- Tournaments ----
    socket.on('tour:join', (d) => socket.join(`tour:${String(d?.id || '')}`));
    socket.on('tour:leave', (d) => socket.leave(`tour:${String(d?.id || '')}`));

    // ---- Chat ----
    socket.on('chat:join', async (d, ack) => {
      if (!user) return ack?.({ error: 'login' });
      const room = String(d?.room || '');
      if (!(await canUseRoom(user.id, room))) return ack?.({ error: 'forbidden' });
      socket.join(`chat:${room}`);
      ack?.({ ok: true });
    });
    socket.on('chat:leave', (d) => socket.leave(`chat:${String(d?.room || '')}`));
    socket.on('chat:send', async (d, ack) => {
      if (!needUser(ack)) return;
      const room = String(d?.room || '');
      if (!socket.rooms.has(`chat:${room}`)) return ack?.({ error: 'Join the chat first' });
      const u = await prisma.user.findUnique({ where: { id: user!.id }, select: { chatBannedUntil: true } });
      if (u?.chatBannedUntil && u.chatBannedUntil > new Date()) return ack?.({ error: 'You are muted from chat for now.' });
      if (!chatRateOk(user!.id)) return ack?.({ error: 'Slow down - too many messages.' });
      const text = cleanChat(d?.text);
      if (!text) return ack?.({ error: 'Empty message' });
      const msg = await prisma.chatMessage.create({ data: { room, userId: user!.id, text } });
      io.to(`chat:${room}`).emit('chat:message', { id: msg.id, room, userId: user!.id, username: user!.username, text, createdAt: msg.createdAt });
      ack?.({ ok: true });
    });
  });
  return io;
}
