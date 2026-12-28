import type { Server, Socket } from 'socket.io';
import { v4 as uuid } from 'uuid';
import { db } from '../db/database.js';
import { verifyToken } from '../utils/auth.js';

interface AuthedSocket extends Socket {
  userId?: string;
}

const activeCalls = new Map<
  string,
  { id: string; callerId: string; participants: string[]; type: 'audio' | 'video'; startedAt: number; answered: boolean }
>();

function postCallSystemMessage(io: Server, userA: string, userB: string, text: string) {
  const conv = db
    .prepare(
      `SELECT c.id FROM conversations c
       JOIN conversation_members m1 ON m1.conversation_id = c.id AND m1.user_id = ?
       JOIN conversation_members m2 ON m2.conversation_id = c.id AND m2.user_id = ?
       WHERE c.type = 'dm'`
    )
    .get(userA, userB) as { id: string } | undefined;
  if (!conv) return;

  const msgId = `m-${uuid().slice(0, 8)}`;
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO messages (id, conversation_id, sender_id, content, type, attachments, read_by, created_at, updated_at)
    VALUES (?, ?, ?, ?, 'system', '[]', ?, ?, ?)
  `).run(msgId, conv.id, userA, text, JSON.stringify([userA]), now, now);
  db.prepare('UPDATE conversations SET updated_at = ? WHERE id = ?').run(now, conv.id);

  const sender = db.prepare('SELECT id, name, avatar_color, title, status FROM users WHERE id = ?').get(userA);
  const hydrated = {
    id: msgId,
    conversation_id: conv.id,
    sender_id: userA,
    sender,
    content: text,
    type: 'system',
    attachments: [],
    reactions: {},
    is_pinned: false,
    is_edited: false,
    is_deleted: false,
    read_by: [userA],
    created_at: now,
    updated_at: now,
  };
  io.to(`user:${userA}`).emit('message:new', hydrated);
  io.to(`user:${userB}`).emit('message:new', hydrated);
}

export function setupSocket(io: Server): void {
  io.use((socket: AuthedSocket, next) => {
    const token = socket.handshake.auth?.token as string | undefined;
    if (!token) return next(new Error('Unauthorized'));
    const payload = verifyToken(token);
    if (!payload) return next(new Error('Invalid token'));
    socket.userId = payload.userId;
    next();
  });

  io.on('connection', (socket: AuthedSocket) => {
    const userId = socket.userId!;
    socket.join(`user:${userId}`);

    // Mark online & broadcast
    db.prepare("UPDATE users SET status = CASE WHEN status = 'offline' THEN 'online' ELSE status END WHERE id = ?").run(userId);
    const userRow = db.prepare('SELECT id, status, custom_status FROM users WHERE id = ?').get(userId) as
      | { id: string; status: string; custom_status: string }
      | undefined;
    if (userRow) {
      io.emit('user:presence', { userId, status: userRow.status, custom_status: userRow.custom_status });
    }

    // Join user's conversations and channels
    const convs = db
      .prepare('SELECT conversation_id FROM conversation_members WHERE user_id = ?')
      .all(userId) as Array<{ conversation_id: string }>;
    for (const c of convs) socket.join(`conv:${c.conversation_id}`);

    const channels = db
      .prepare(
        `SELECT ch.id FROM channels ch
         JOIN team_members tm ON tm.team_id = ch.team_id
         WHERE tm.user_id = ?`
      )
      .all(userId) as Array<{ id: string }>;
    for (const ch of channels) socket.join(`chan:${ch.id}`);

    socket.on('conversation:join', (conversationId: string) => {
      socket.join(`conv:${conversationId}`);
    });

    socket.on('channel:join', (channelId: string) => {
      socket.join(`chan:${channelId}`);
    });

    // Typing indicators
    socket.on('typing:start', ({ conversationId, channelId }: { conversationId?: string; channelId?: string }) => {
      if (conversationId) {
        socket.to(`conv:${conversationId}`).emit('typing:update', { conversationId, userId, isTyping: true });
      }
      if (channelId) {
        socket.to(`chan:${channelId}`).emit('typing:update', { channelId, userId, isTyping: true });
      }
    });

    socket.on('typing:stop', ({ conversationId, channelId }: { conversationId?: string; channelId?: string }) => {
      if (conversationId) {
        socket.to(`conv:${conversationId}`).emit('typing:update', { conversationId, userId, isTyping: false });
      }
      if (channelId) {
        socket.to(`chan:${channelId}`).emit('typing:update', { channelId, userId, isTyping: false });
      }
    });

    // =====================
    // WebRTC 1:1 & Group Calling Signaling
    // =====================
    socket.on(
      'call:initiate',
      ({ targetUserIds, type, isGroup, roomId }: { targetUserIds: string[]; type: 'audio' | 'video'; isGroup?: boolean; roomId?: string }) => {
        const callId = roomId || `call-${uuid().slice(0, 8)}`;
        const caller = db.prepare('SELECT id, name, avatar_color, title FROM users WHERE id = ?').get(userId);
        activeCalls.set(callId, {
          id: callId,
          callerId: userId,
          participants: [userId, ...targetUserIds],
          type,
          startedAt: Date.now(),
          answered: false,
        });

        socket.join(`call:${callId}`);
        for (const targetId of targetUserIds) {
          io.to(`user:${targetId}`).emit('call:incoming', {
            callId,
            caller,
            type,
            isGroup: Boolean(isGroup || targetUserIds.length > 1),
          });
        }
        socket.emit('call:initiated', { callId });
      }
    );

    socket.on('call:accept', ({ callId }: { callId: string }) => {
      const info = activeCalls.get(callId);
      if (info) info.answered = true;
      socket.join(`call:${callId}`);
      socket.to(`call:${callId}`).emit('call:accepted', { callId, userId });
    });

    socket.on('call:reject', ({ callId, callerId }: { callId: string; callerId?: string }) => {
      const info = activeCalls.get(callId);
      const rejector = db.prepare('SELECT name FROM users WHERE id = ?').get(userId) as { name: string } | undefined;
      const now = new Date().toISOString();

      if (info) {
        db.prepare(`
          INSERT OR REPLACE INTO calls (id, caller_id, participants, type, is_group, status, started_at, ended_at, duration_seconds)
          VALUES (?, ?, ?, ?, ?, 'declined', ?, ?, 0)
        `).run(callId, info.callerId, JSON.stringify(info.participants), info.type, info.participants.length > 2 ? 1 : 0, new Date(info.startedAt).toISOString(), now);

        for (const pid of info.participants) {
          io.to(`user:${pid}`).emit('call:rejected', { callId, userId, rejectorName: rejector?.name || 'User' });
        }

        if (info.participants.length === 2) {
          postCallSystemMessage(io, info.callerId, userId, `${info.type === 'video' ? 'Video' : 'Audio'} call declined by ${rejector?.name || 'colleague'}`);
        }

        const notifId = `n-${uuid().slice(0, 8)}`;
        const body = `${rejector?.name || 'Colleague'} declined your ${info.type} call`;
        db.prepare(`
          INSERT INTO notifications (id, user_id, type, title, body, link, is_read, metadata, created_at)
          VALUES (?, ?, 'missed_call', 'Call declined', ?, '/calls', 0, ?, ?)
        `).run(notifId, info.callerId, body, JSON.stringify({ fromUserId: userId }), now);
        io.to(`user:${info.callerId}`).emit('notification:new', { id: notifId, type: 'missed_call', title: 'Call declined', body, created_at: now });

        activeCalls.delete(callId);
      } else if (callerId) {
        io.to(`user:${callerId}`).emit('call:rejected', { callId, userId, rejectorName: rejector?.name || 'User' });
      }
    });

    socket.on('call:end', ({ callId }: { callId: string }) => {
      const info = activeCalls.get(callId);
      const ender = db.prepare('SELECT name FROM users WHERE id = ?').get(userId) as { name: string } | undefined;
      if (info) {
        const duration = info.answered ? Math.max(1, Math.round((Date.now() - info.startedAt) / 1000)) : 0;
        const status = info.answered ? 'ended' : 'missed';
        const now = new Date().toISOString();

        db.prepare(`
          INSERT OR REPLACE INTO calls (id, caller_id, participants, type, is_group, status, started_at, ended_at, duration_seconds)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).run(
          callId,
          info.callerId,
          JSON.stringify(info.participants),
          info.type,
          info.participants.length > 2 ? 1 : 0,
          status,
          new Date(info.startedAt).toISOString(),
          now,
          duration
        );

        for (const pid of info.participants) {
          io.to(`user:${pid}`).emit('call:ended', { callId, endedBy: userId, endedByName: ender?.name || 'User', status, duration });
        }

        if (info.participants.length === 2) {
          const otherId = info.participants.find((id) => id !== info.callerId) || userId;
          const label = status === 'missed'
            ? `Missed ${info.type} call`
            : `${info.type === 'video' ? 'Video' : 'Audio'} call ended • ${Math.floor(duration / 60)}m ${duration % 60}s`;
          postCallSystemMessage(io, info.callerId, otherId, label);

          if (status === 'missed') {
            const caller = db.prepare('SELECT name FROM users WHERE id = ?').get(info.callerId) as { name: string } | undefined;
            const notifId = `n-${uuid().slice(0, 8)}`;
            const body = `${caller?.name || 'Colleague'} tried to call you (${info.type})`;
            db.prepare(`
              INSERT INTO notifications (id, user_id, type, title, body, link, is_read, metadata, created_at)
              VALUES (?, ?, 'missed_call', 'Missed call', ?, '/calls', 0, ?, ?)
            `).run(notifId, otherId, body, JSON.stringify({ fromUserId: info.callerId }), now);
            io.to(`user:${otherId}`).emit('notification:new', { id: notifId, type: 'missed_call', title: 'Missed call', body, created_at: now });
          }
        }
        activeCalls.delete(callId);
      }
      io.to(`call:${callId}`).emit('call:ended', { callId, endedBy: userId, endedByName: ender?.name || 'User' });
      socket.leave(`call:${callId}`);
    });

    // SDP Offer / Answer / ICE Candidate relay
    socket.on('webrtc:offer', ({ callId, targetUserId, offer }: { callId: string; targetUserId?: string; offer: unknown }) => {
      if (targetUserId) {
        io.to(`user:${targetUserId}`).emit('webrtc:offer', { callId, fromUserId: userId, offer });
      } else {
        socket.to(`call:${callId}`).emit('webrtc:offer', { callId, fromUserId: userId, offer });
      }
    });

    socket.on('webrtc:answer', ({ callId, targetUserId, answer }: { callId: string; targetUserId?: string; answer: unknown }) => {
      if (targetUserId) {
        io.to(`user:${targetUserId}`).emit('webrtc:answer', { callId, fromUserId: userId, answer });
      } else {
        socket.to(`call:${callId}`).emit('webrtc:answer', { callId, fromUserId: userId, answer });
      }
    });

    socket.on('webrtc:ice-candidate', ({ callId, targetUserId, candidate }: { callId: string; targetUserId?: string; candidate: unknown }) => {
      if (targetUserId) {
        io.to(`user:${targetUserId}`).emit('webrtc:ice-candidate', { callId, fromUserId: userId, candidate });
      } else {
        socket.to(`call:${callId}`).emit('webrtc:ice-candidate', { callId, fromUserId: userId, candidate });
      }
    });

    socket.on('call:media-state', ({ callId, audioMuted, videoOff, screenSharing }: { callId: string; audioMuted?: boolean; videoOff?: boolean; screenSharing?: boolean }) => {
      socket.to(`call:${callId}`).emit('call:media-state', { callId, userId, audioMuted, videoOff, screenSharing });
    });

    socket.on('call:recording-state', ({ callId, meetingCode, isRecording }: { callId: string; meetingCode?: string; isRecording: boolean }) => {
      const u = db.prepare('SELECT name FROM users WHERE id = ?').get(userId) as { name: string } | undefined;
      const payload = { callId, userId, userName: u?.name || 'Participant', isRecording };
      socket.to(`call:${callId}`).emit('call:recording-state', payload);
      if (meetingCode) {
        socket.to(`meeting:${meetingCode}`).emit('call:recording-state', payload);
      }
    });

    // =====================
    // Group Video Meeting Room Signaling
    // =====================
    socket.on('meeting:join', ({ meetingCode }: { meetingCode: string }) => {
      socket.join(`meeting:${meetingCode}`);
      const user = db.prepare('SELECT id, name, avatar_color, title FROM users WHERE id = ?').get(userId);
      socket.to(`meeting:${meetingCode}`).emit('meeting:user-joined', { meetingCode, user });
    });

    socket.on('meeting:leave', ({ meetingCode }: { meetingCode: string }) => {
      socket.leave(`meeting:${meetingCode}`);
      socket.to(`meeting:${meetingCode}`).emit('meeting:user-left', { meetingCode, userId });
    });

    socket.on('meeting:chat', ({ meetingCode, text, fileUrl, fileName }: { meetingCode: string; text: string; fileUrl?: string; fileName?: string }) => {
      const user = db.prepare('SELECT id, name, avatar_color FROM users WHERE id = ?').get(userId) as { id: string; name: string; avatar_color: string };
      io.to(`meeting:${meetingCode}`).emit('meeting:chat', {
        id: uuid().slice(0, 8),
        sender: user,
        text,
        fileUrl,
        fileName,
        createdAt: new Date().toISOString(),
      });
    });

    socket.on('meeting:reaction', ({ meetingCode, emoji }: { meetingCode: string; emoji: string }) => {
      const user = db.prepare('SELECT name FROM users WHERE id = ?').get(userId) as { name: string };
      io.to(`meeting:${meetingCode}`).emit('meeting:reaction', { userId, name: user?.name || 'User', emoji });
    });

    socket.on('meeting:mute-participant', ({ meetingCode, targetUserId }: { meetingCode: string; targetUserId: string }) => {
      io.to(`user:${targetUserId}`).emit('meeting:force-mute', { meetingCode, byUserId: userId });
    });

    socket.on('disconnect', () => {
      // Only mark offline if no other sockets for this user remain
      const room = io.sockets.adapter.rooms.get(`user:${userId}`);
      if (!room || room.size === 0) {
        db.prepare("UPDATE users SET status = 'offline' WHERE id = ?").run(userId);
        io.emit('user:presence', { userId, status: 'offline' });
      }
    });
  });
}
