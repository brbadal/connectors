import { io, type Socket } from 'socket.io-client';
import { API_BASE, getToken } from './api';

let socketInstance: Socket | null = null;

export function connectSocket(): Socket {
  if (socketInstance?.connected) return socketInstance;
  if (socketInstance) socketInstance.disconnect();

  socketInstance = io(API_BASE || '/', {
    auth: { token: getToken() },
    transports: ['websocket', 'polling'],
  });
  return socketInstance;
}

export function getSocket(): Socket | null {
  return socketInstance;
}

export function disconnectSocket(): void {
  if (socketInstance) {
    socketInstance.disconnect();
    socketInstance = null;
  }
}
