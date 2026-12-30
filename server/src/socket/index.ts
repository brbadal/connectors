import type { Server, Socket } from 'socket.io';
import { v4 as uuid } from 'uuid';
import { db } from '../db/database.js';
import { verifyToken } from '../utils/auth.js';

interface AuthedSocket extends Socket {
  userId?: string;
}

const activeCalls = new Map<
  string,
  {
    id: string;
    callerId: string;
    participants: string[];
    joinedUserIds: Set<string>;
    type: 'audio' | 'video';
    startedAt: number;
    answered: boolean;
    groupConvId?: string;
  }
>();

export function getActiveCallsForUser(userId: string) {
  const list: Array<{
    callId: string;
    type: 'audio' | 'video';
    participants: string[];
    joinedCount: number;
    groupConvId?: string;
  }> = [];
  for (const c of activeCalls.values()) {
    if (c.participants.includes(userId) && c.joinedUserIds.size > 0) {
      list.push({
        callId: c.id,
        type: c.type,
        participants: c.participants,
        joinedCount: c.joinedUserIds.size,
        groupConvId: c.groupConvId,
      });
    }
  }
  return list;
}

function broadcastCallActiveUpdate(io: Server, info: NonNullable<ReturnType<typeof activeCalls.get>>, active: boolean) {
  for (const pid of info.participants) {
    io.to(`user:${pid}`).emit('call:active-update', {
      callId: info.id,
      type: info.type,
      participants: info.participants,
      joinedCount: active ? info.joinedUserIds.size : 0,
      groupConvId: info.groupConvId,
      active,
    });
  }
}

async function postCallSystemMessage(io: Server, userA: string, userB: string, text: string) {
  const conv = await db.get<{ id: string }>(
    `SELECT c.id FROM conversations c
     JOIN conversation_members m1 ON m1.conversation_id = c.id AND m1.user_id = ?
     JOIN conversation_members m2 ON m2.conversation_id = c.id AND m2.user_id = ?
     WHERE c.type = 'dm'`,
    userA,
    userB
  );
  if (!conv) return;

  const msgId = `m-${uuid().slice(0, 8)}`;
  const now = new Date().toISOString();
  await db.run(
    `INSERT INTO messages (id, conversation_id, sender_id, content, type, attachments, read_by, created_at, updated_at)
     VALUES (?, ?, ?, ?, 'system', '[]', ?, ?, ?)`,
    msgId,
    conv.id,
    userA,
    text,
    JSON.stringify([userA]),
    now,
    now
  );
  await db.run('UPDATE conversations SET updated_at = ? WHERE id = ?', now, conv.id);

  const sender = await db.get('SELECT id, name, avatar_color, avatar_url, title, status FROM users WHERE id = ?', userA);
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

async function postGroupCallSystemMessage(io: Server, groupConvId: string, actorId: string, text: string) {
  const conv = await db.get<{ id: string }>('SELECT id FROM conversations WHERE id = ?', groupConvId);
  if (!conv) return;

  const msgId = `m-${uuid().slice(0, 8)}`;
  const now = new Date().toISOString();
  await db.run(
    `INSERT INTO messages (id, conversation_id, sender_id, content, type, attachments, read_by, created_at, updated_at)
     VALUES (?, ?, ?, ?, 'system', '[]', ?, ?, ?)`,
    msgId,
    conv.id,
    actorId,
    text,
    JSON.stringify([actorId]),
    now,
    now
  );
  await db.run('UPDATE conversations SET updated_at = ? WHERE id = ?', now, conv.id);

  const sender = await db.get('SELECT id, name, avatar_color, avatar_url, title, status FROM users WHERE id = ?', actorId);
  const hydrated = {
    id: msgId,
    conversation_id: conv.id,
    sender_id: actorId,
    sender,
    content: text,
    type: 'system',
    attachments: [],
    reactions: {},
    is_pinned: false,
    is_edited: false,
    is_deleted: false,
    read_by: [actorId],
    created_at: now,
    updated_at: now,
  };
  const members = await db.all<{ user_id: string; is_hidden: number }>(
    'SELECT user_id, is_hidden FROM conversation_members WHERE conversation_id = ?',
    conv.id
  );
  for (const m of members) {
    if (!m.is_hidden) io.to(`user:${m.user_id}`).emit('message:new', hydrated);
  }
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

  io.on('connection', async (socket: AuthedSocket) => {
    const userId = socket.userId!;
    socket.join(`user:${userId}`);

    // Mark online & broadcast
    await db.run("UPDATE users SET status = CASE WHEN status = 'offline' THEN 'online' ELSE status END WHERE id = ?", userId);
    const userRow = await db.get<{ id: string; status: string; custom_status: string }>(
      'SELECT id, status, custom_status FROM users WHERE id = ?',
      userId
    );
    if (userRow) {
      io.emit('user:presence', { userId, status: userRow.status, custom_status: userRow.custom_status });
    }

    // Join user's conversations and channels
    const convs = await db.all<{ conversation_id: string }>(
      'SELECT conversation_id FROM conversation_members WHERE user_id = ?',
      userId
    );
    for (const c of convs) socket.join(`conv:${c.conversation_id}`);

    const channels = await db.all<{ id: string }>(
      `SELECT ch.id FROM channels ch
       JOIN team_members tm ON tm.team_id = ch.team_id
       WHERE tm.user_id = ?`,
      userId
    );
    for (const ch of channels) socket.join(`chan:${ch.id}`);

    // If this user is currently being rung in an active call, deliver call:incoming on connect
    for (const info of activeCalls.values()) {
      if (info.participants.includes(userId) && !info.joinedUserIds.has(userId) && !info.answered) {
        const caller = await db.get('SELECT id, name, avatar_color, avatar_url, title FROM users WHERE id = ?', info.callerId);
        socket.emit('call:incoming', {
          callId: info.id,
          caller,
          type: info.type,
          isGroup: info.participants.length > 2,
        });
      }
    }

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
      async ({ targetUserIds, type, isGroup, roomId, groupConvId }: { targetUserIds: string[]; type: 'audio' | 'video'; isGroup?: boolean; roomId?: string; groupConvId?: string }) => {
        const callId = roomId || `call-${uuid().slice(0, 8)}`;
        activeCalls.set(callId, {
          id: callId,
          callerId: userId,
          participants: [userId, ...targetUserIds],
          joinedUserIds: new Set([userId]),
          type,
          startedAt: Date.now(),
          answered: false,
          groupConvId,
        });
        socket.join(`call:${callId}`);

        const caller = await db.get('SELECT id, name, avatar_color, avatar_url, title FROM users WHERE id = ?', userId);
        // If caller cancelled while db.get was in flight, abort ringing callees
        if (!activeCalls.has(callId)) return;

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
      if (info) {
        info.answered = true;
        info.joinedUserIds.add(userId);
        broadcastCallActiveUpdate(io, info, true);
        for (const pid of info.participants) {
          if (pid !== userId && !info.joinedUserIds.has(pid)) {
            socket.emit('call:invited', { callId, targetUserId: pid, invitedByName: 'Host' });
          }
        }
      }
      socket.join(`call:${callId}`);
      socket.to(`call:${callId}`).emit('call:accepted', { callId, userId });
    });

    socket.on('call:rejoin', ({ callId }: { callId: string }) => {
      const info = activeCalls.get(callId);
      if (!info) return;
      if (!info.participants.includes(userId)) {
        info.participants.push(userId);
      }
      info.answered = true;
      info.joinedUserIds.add(userId);
      socket.join(`call:${callId}`);
      for (const pid of info.participants) {
        if (pid !== userId && !info.joinedUserIds.has(pid)) {
          socket.emit('call:invited', { callId, targetUserId: pid, invitedByName: 'Host' });
        }
      }
      socket.to(`call:${callId}`).emit('call:accepted', { callId, userId });
      broadcastCallActiveUpdate(io, info, true);
    });

    socket.on(
      'call:invite',
      async ({
        callId,
        targetUserId,
        type,
        isGroup,
      }: {
        callId: string;
        targetUserId: string;
        type?: 'audio' | 'video';
        isGroup?: boolean;
      }) => {
        if (!targetUserId) return;
        const info = activeCalls.get(callId);
        if (info && !info.participants.includes(targetUserId)) {
          info.participants.push(targetUserId);
        }

        // Auto-create (or reuse an existing auto-created Call Group, never a custom-named group) when 3rd+ participant is invited
        if (info && info.participants.length >= 3) {
          const now = new Date().toISOString();
          if (!info.groupConvId) {
            const candidateConvs = await db.all<{ id: string; name: string }>(
              "SELECT id, name FROM conversations WHERE type = 'group'"
            );
            const targetKey = [...info.participants].sort().join(',');
            const memberFirstNames = new Set<string>();
            for (const pid of info.participants) {
              const u = await db.get<{ name: string }>('SELECT name FROM users WHERE id = ?', pid);
              if (u?.name) memberFirstNames.add(u.name.split(' ')[0]);
            }
            for (const c of candidateConvs) {
              const mems = await db.all<{ user_id: string }>(
                'SELECT user_id FROM conversation_members WHERE conversation_id = ?',
                c.id
              );
              if ([...mems.map((m) => m.user_id)].sort().join(',') === targetKey) {
                const nameParts = (c.name || '').split(',').map((s) => s.trim()).filter(Boolean);
                const isAutoCallGroupName =
                  nameParts.length >= 2 && nameParts.every((p) => memberFirstNames.has(p) || /^\+\d+$/.test(p));
                if (isAutoCallGroupName) {
                  info.groupConvId = c.id;
                  break;
                }
              }
            }
          }
          if (!info.groupConvId) {
            const convId = `conv-${uuid().slice(0, 8)}`;
            const memberNames: string[] = [];
            for (const pid of info.participants) {
              const u = await db.get<{ name: string }>('SELECT name FROM users WHERE id = ?', pid);
              if (u?.name) memberNames.push(u.name.split(' ')[0]);
            }
            const groupName = memberNames.slice(0, 3).join(', ') + (memberNames.length > 3 ? ` +${memberNames.length - 3}` : '');
            await db.run(
              `INSERT INTO conversations (id, type, name, avatar_color, created_by, created_at, updated_at)
               VALUES (?, 'group', ?, '#2B6CB0', ?, ?, ?)`,
              convId,
              groupName || 'Call Group',
              info.callerId,
              now,
              now
            );
            for (const pid of info.participants) {
              await db.run(
                `INSERT OR IGNORE INTO conversation_members (conversation_id, user_id, role, unread_count, request_status, last_read_at)
                 VALUES (?, ?, ?, 0, 'accepted', ?)`,
                convId,
                pid,
                pid === info.callerId ? 'admin' : 'member',
                now
              );
            }
            info.groupConvId = convId;
          } else {
            await db.run(
              `INSERT OR IGNORE INTO conversation_members (conversation_id, user_id, role, unread_count, request_status, last_read_at)
               VALUES (?, ?, 'member', 0, 'accepted', ?)`,
              info.groupConvId,
              targetUserId,
              now
            );
            // Update auto-generated Call Group name (e.g. "badal, Second, Thired +1") if it hasn't been custom-renamed
            const existingGrp = await db.get<{ name: string }>('SELECT name FROM conversations WHERE id = ?', info.groupConvId);
            const memRows = await db.all<{ name: string }>(
              `SELECT u.name FROM conversation_members cm JOIN users u ON u.id = cm.user_id WHERE cm.conversation_id = ?`,
              info.groupConvId
            );
            const firstNames = memRows.map((m) => m.name.split(' ')[0]);
            const nameSet = new Set(firstNames);
            const nameParts = (existingGrp?.name || '').split(',').map((s) => s.trim()).filter(Boolean);
            const wasAutoNamed =
              nameParts.length >= 2 && nameParts.every((p) => nameSet.has(p) || /^\+\d+$/.test(p) || p.includes(' +'));
            if (wasAutoNamed && firstNames.length >= 3) {
              const updatedName = firstNames.slice(0, 3).join(', ') + (firstNames.length > 3 ? ` +${firstNames.length - 3}` : '');
              await db.run('UPDATE conversations SET name = ?, updated_at = ? WHERE id = ?', updatedName, now, info.groupConvId);
            }
          }
          for (const pid of info.participants) {
            io.in(`user:${pid}`).socketsJoin(`conv:${info.groupConvId}`);
            io.to(`user:${pid}`).emit('conversation:created', { conversationId: info.groupConvId });
          }
          broadcastCallActiveUpdate(io, info, true);
        }

        const caller = (await db.get<{ name?: string }>('SELECT id, name, avatar_color, avatar_url, title FROM users WHERE id = ?', userId)) || {};
        io.to(`user:${targetUserId}`).emit('call:incoming', {
          callId,
          caller,
          type: type || info?.type || 'audio',
          isGroup: Boolean(isGroup ?? true),
        });
        const invitedPayload = {
          callId,
          targetUserId,
          invitedByName: caller.name || 'Participant',
        };
        io.to(`call:${callId}`).emit('call:invited', invitedPayload);
        if (info) {
          for (const pid of info.participants) {
            if (pid !== targetUserId) {
              io.to(`user:${pid}`).emit('call:invited', invitedPayload);
            }
          }
        }
      }
    );

    socket.on('call:reject', async ({ callId, callerId }: { callId: string; callerId?: string }) => {
      const info = activeCalls.get(callId);
      const rejector = await db.get<{ name: string }>('SELECT name FROM users WHERE id = ?', userId);
      const now = new Date().toISOString();

      if (info) {
        // If this is an ongoing group call with 2+ other people still in it, only notify of this user's decline
        if (info.answered && info.joinedUserIds.size >= 2) {
          io.to(`call:${callId}`).emit('call:participant-declined', {
            callId,
            userId,
            rejectorName: rejector?.name || 'User',
          });
          return;
        }

        await db.run(
          `INSERT INTO calls (id, caller_id, participants, type, is_group, status, started_at, ended_at, duration_seconds)
           VALUES (?, ?, ?, ?, ?, 'declined', ?, ?, 0)
           ON CONFLICT (id) DO UPDATE SET status = 'declined', ended_at = EXCLUDED.ended_at`,
          callId,
          info.callerId,
          JSON.stringify(info.participants),
          info.type,
          info.participants.length > 2 ? 1 : 0,
          new Date(info.startedAt).toISOString(),
          now
        );

        for (const pid of info.participants) {
          io.to(`user:${pid}`).emit('call:rejected', { callId, userId, rejectorName: rejector?.name || 'User' });
        }

        if (info.participants.length === 2) {
          await postCallSystemMessage(
            io,
            info.callerId,
            userId,
            `${info.type === 'video' ? 'Video' : 'Audio'} call declined by ${rejector?.name || 'colleague'}`
          );
        }

        const notifId = `n-${uuid().slice(0, 8)}`;
        const body = `${rejector?.name || 'Colleague'} declined your ${info.type} call`;
        await db.run(
          `INSERT INTO notifications (id, user_id, type, title, body, link, is_read, metadata, created_at)
           VALUES (?, ?, 'missed_call', 'Call declined', ?, '/calls', 0, ?, ?)`,
          notifId,
          info.callerId,
          body,
          JSON.stringify({ fromUserId: userId }),
          now
        );
        io.to(`user:${info.callerId}`).emit('notification:new', {
          id: notifId,
          type: 'missed_call',
          title: 'Call declined',
          body,
          created_at: now,
        });

        activeCalls.delete(callId);
      } else if (callerId) {
        io.to(`user:${callerId}`).emit('call:rejected', { callId, userId, rejectorName: rejector?.name || 'User' });
      }
    });

    socket.on('call:end', async ({ callId }: { callId: string }) => {
      const info = activeCalls.get(callId);
      const ender = await db.get<{ name: string }>('SELECT name FROM users WHERE id = ?', userId);
      socket.leave(`call:${callId}`);

      if (info) {
        info.joinedUserIds.delete(userId);

        // If 2+ participants are still active in a group call, keep the call alive for them!
        if (info.answered && info.joinedUserIds.size >= 2) {
          io.to(`call:${callId}`).emit('call:participant-left', {
            callId,
            userId,
            userName: ender?.name || 'Participant',
          });
          broadcastCallActiveUpdate(io, info, true);
          return;
        }
        broadcastCallActiveUpdate(io, info, false);

        const duration = info.answered ? Math.max(1, Math.round((Date.now() - info.startedAt) / 1000)) : 0;
        const status = info.answered ? 'ended' : 'missed';
        const now = new Date().toISOString();

        await db.run(
          `INSERT INTO calls (id, caller_id, participants, type, is_group, status, started_at, ended_at, duration_seconds)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT (id) DO UPDATE SET status = EXCLUDED.status, ended_at = EXCLUDED.ended_at, duration_seconds = EXCLUDED.duration_seconds`,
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
          io.to(`user:${pid}`).emit('call:ended', {
            callId,
            endedBy: userId,
            endedByName: ender?.name || 'User',
            status,
            duration,
          });
        }

        if (info.participants.length === 2) {
          const otherId = info.participants.find((id) => id !== info.callerId) || userId;
          const label =
            status === 'missed'
              ? `Missed ${info.type} call`
              : `${info.type === 'video' ? 'Video' : 'Audio'} call ended • ${Math.floor(duration / 60)}m ${duration % 60}s`;
          await postCallSystemMessage(io, info.callerId, otherId, label);

          if (status === 'missed') {
            const caller = await db.get<{ name: string }>('SELECT name FROM users WHERE id = ?', info.callerId);
            const notifId = `n-${uuid().slice(0, 8)}`;
            const body = `${caller?.name || 'Colleague'} tried to call you (${info.type})`;
            await db.run(
              `INSERT INTO notifications (id, user_id, type, title, body, link, is_read, metadata, created_at)
               VALUES (?, ?, 'missed_call', 'Missed call', ?, '/calls', 0, ?, ?)`,
              notifId,
              otherId,
              body,
              JSON.stringify({ fromUserId: info.callerId }),
              now
            );
            io.to(`user:${otherId}`).emit('notification:new', {
              id: notifId,
              type: 'missed_call',
              title: 'Missed call',
              body,
              created_at: now,
            });
          }
        } else if (info.groupConvId) {
          const label =
            status === 'missed'
              ? `Missed group ${info.type} call`
              : `${info.type === 'video' ? 'Video' : 'Audio'} call ended • ${Math.floor(duration / 60)}m ${duration % 60}s`;
          await postGroupCallSystemMessage(io, info.groupConvId, info.callerId, label);
        }
        activeCalls.delete(callId);
      } else {
        io.to(`call:${callId}`).emit('call:ended', { callId, endedBy: userId, endedByName: ender?.name || 'User' });
      }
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

    socket.on('call:recording-state', async ({ callId, meetingCode, isRecording }: { callId: string; meetingCode?: string; isRecording: boolean }) => {
      const u = await db.get<{ name: string }>('SELECT name FROM users WHERE id = ?', userId);
      const payload = { callId, userId, userName: u?.name || 'Participant', isRecording };
      socket.to(`call:${callId}`).emit('call:recording-state', payload);
      if (meetingCode) {
        socket.to(`meeting:${meetingCode}`).emit('call:recording-state', payload);
      }
    });

    // =====================
    // AI Meeting Assistant Real-Time Transcription & Consent Sync
    // =====================
    socket.on(
      'ai:transcription-state',
      async ({
        callId,
        meetingCode,
        enabled,
        paused,
        language,
      }: {
        callId: string;
        meetingCode?: string;
        enabled: boolean;
        paused?: boolean;
        language?: string;
      }) => {
        const u = await db.get<{ name: string }>('SELECT name FROM users WHERE id = ?', userId);
        const payload = {
          callId,
          meetingCode,
          enabled,
          paused: Boolean(paused),
          language: language || 'en-US',
          startedBy: userId,
          startedByName: u?.name || 'Participant',
        };
        io.to(`call:${callId}`).emit('ai:transcription-state', payload);
        if (meetingCode) {
          io.to(`meeting:${meetingCode}`).emit('ai:transcription-state', payload);
        }
      }
    );

    socket.on(
      'ai:transcription-consent',
      async ({ callId, meetingCode, consented }: { callId: string; meetingCode?: string; consented: boolean }) => {
        const u = await db.get<{ name: string }>('SELECT name FROM users WHERE id = ?', userId);
        const payload = { callId, meetingCode, userId, userName: u?.name || 'Participant', consented };
        io.to(`call:${callId}`).emit('ai:transcription-consent', payload);
        if (meetingCode) {
          io.to(`meeting:${meetingCode}`).emit('ai:transcription-consent', payload);
        }
      }
    );

    socket.on(
      'ai:transcript-segment',
      async ({
        id,
        callId,
        meetingCode,
        text,
        language,
        timestampMs,
      }: {
        id?: string;
        callId: string;
        meetingCode?: string;
        text: string;
        language?: string;
        timestampMs?: number;
      }) => {
        if (!text?.trim()) return;
        const u = await db.get<{ name: string }>('SELECT name FROM users WHERE id = ?', userId);
        const payload = {
          id: id || `seg-${uuid().slice(0, 8)}`,
          callId,
          meetingCode,
          speakerId: userId,
          speakerName: u?.name || 'Participant',
          text: text.trim(),
          language: language || 'en-US',
          timestampMs: timestampMs || Date.now(),
        };
        io.to(`call:${callId}`).emit('ai:transcript-segment', payload);
        if (meetingCode) {
          io.to(`meeting:${meetingCode}`).emit('ai:transcript-segment', payload);
        }
      }
    );

    // =====================
    // Group Video Meeting Room Signaling
    // =====================
    socket.on('meeting:join', async ({ meetingCode }: { meetingCode: string }) => {
      socket.join(`meeting:${meetingCode}`);
      const user = await db.get('SELECT id, name, avatar_color, avatar_url, title FROM users WHERE id = ?', userId);
      socket.to(`meeting:${meetingCode}`).emit('meeting:user-joined', { meetingCode, user });
    });

    socket.on('meeting:leave', ({ meetingCode }: { meetingCode: string }) => {
      socket.leave(`meeting:${meetingCode}`);
      socket.to(`meeting:${meetingCode}`).emit('meeting:user-left', { meetingCode, userId });
    });

    socket.on('meeting:chat', async ({ meetingCode, text, fileUrl, fileName }: { meetingCode: string; text: string; fileUrl?: string; fileName?: string }) => {
      const user = await db.get<{ id: string; name: string; avatar_color: string }>(
        'SELECT id, name, avatar_color FROM users WHERE id = ?',
        userId
      );
      io.to(`meeting:${meetingCode}`).emit('meeting:chat', {
        id: uuid().slice(0, 8),
        sender: user,
        text,
        fileUrl,
        fileName,
        createdAt: new Date().toISOString(),
      });
    });

    socket.on('meeting:reaction', async ({ meetingCode, emoji }: { meetingCode: string; emoji: string }) => {
      const user = await db.get<{ name: string }>('SELECT name FROM users WHERE id = ?', userId);
      io.to(`meeting:${meetingCode}`).emit('meeting:reaction', { userId, name: user?.name || 'User', emoji });
    });

    socket.on('meeting:mute-participant', ({ meetingCode, targetUserId }: { meetingCode: string; targetUserId: string }) => {
      io.to(`user:${targetUserId}`).emit('meeting:force-mute', { meetingCode, byUserId: userId });
    });

    socket.on('disconnect', async () => {
      // Only mark offline if no other sockets for this user remain
      const room = io.sockets.adapter.rooms.get(`user:${userId}`);
      if (!room || room.size === 0) {
        await db.run("UPDATE users SET status = 'offline' WHERE id = ?", userId);
        io.emit('user:presence', { userId, status: 'offline' });
      }

      // Clean up any active calls where this user no longer has a socket in the call room
      // (even if the user has another browser tab open!)
      let disconnectedName: string | null = null;
      for (const [cid, info] of activeCalls.entries()) {
        if (!info.joinedUserIds.has(userId)) continue;
        const callRoom = io.sockets.adapter.rooms.get(`call:${cid}`);
        const stillInCall = Array.from(callRoom || []).some(
          (sid) => (io.sockets.sockets.get(sid) as AuthedSocket | undefined)?.userId === userId
        );
        if (stillInCall) continue;

        if (disconnectedName === null) {
          const disconnectedUser = await db.get<{ name: string }>('SELECT name FROM users WHERE id = ?', userId);
          disconnectedName = disconnectedUser?.name || 'Participant';
        }

        info.joinedUserIds.delete(userId);
        if (info.answered && info.joinedUserIds.size >= 2) {
          io.to(`call:${cid}`).emit('call:participant-left', {
            callId: cid,
            userId,
            userName: disconnectedName,
          });
          broadcastCallActiveUpdate(io, info, true);
        } else {
          broadcastCallActiveUpdate(io, info, false);
          for (const pid of info.participants) {
            io.to(`user:${pid}`).emit('call:ended', {
              callId: cid,
              endedBy: userId,
              endedByName: disconnectedName,
            });
          }
          if (info.groupConvId) {
            const duration = info.answered ? Math.max(1, Math.round((Date.now() - info.startedAt) / 1000)) : 0;
            const label = info.answered
              ? `${info.type === 'video' ? 'Video' : 'Audio'} call ended • ${Math.floor(duration / 60)}m ${duration % 60}s`
              : `Missed group ${info.type} call`;
            await postGroupCallSystemMessage(io, info.groupConvId, info.callerId, label);
          }
          activeCalls.delete(cid);
        }
      }
    });
  });
}
