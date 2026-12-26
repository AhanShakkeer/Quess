import type { Server } from 'socket.io';

let io: Server | null = null;
const online = new Map<string, number>(); // userId -> number of open sockets
const listeners: Array<(userId: string, online: boolean) => void> = [];

export function setIO(s: Server) { io = s; }
export function getIO(): Server {
  if (!io) throw new Error('Socket server not ready');
  return io;
}
export function emitToUser(userId: string, event: string, data: unknown) {
  io?.to(`user:${userId}`).emit(event, data);
}
export function isOnline(userId: string) { return (online.get(userId) || 0) > 0; }
export function onlineCount() { return online.size; }
export function onPresenceChange(fn: (userId: string, online: boolean) => void) { listeners.push(fn); }

export function userConnected(userId: string) {
  const n = (online.get(userId) || 0) + 1;
  online.set(userId, n);
  if (n === 1) listeners.forEach((f) => f(userId, true));
}
export function userDisconnected(userId: string) {
  const n = (online.get(userId) || 1) - 1;
  if (n <= 0) {
    online.delete(userId);
    listeners.forEach((f) => f(userId, false));
  } else online.set(userId, n);
}
