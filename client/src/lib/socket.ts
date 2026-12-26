import { io, Socket } from 'socket.io-client';

let socket: Socket | null = null;

export function getSocket(): Socket {
  if (!socket) socket = io({ withCredentials: true, transports: ['websocket', 'polling'] });
  return socket;
}

/** Reconnect so the server sees the new login cookie. */
export function resetSocket() {
  if (socket) {
    socket.disconnect();
    socket.connect();
  }
}

export function emitAck<T = any>(event: string, data?: any): Promise<T> {
  return new Promise((resolve) => getSocket().emit(event, data, (r: T) => resolve(r)));
}
