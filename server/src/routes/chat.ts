import { Router } from 'express';
import { v4 as uuid } from 'uuid';
import { db } from '../db/database.js';
import { requireAuth, type AuthenticatedRequest } from '../utils/auth.js';

const router = Router();
router.use(requireAuth);

async function hydrateMessage(row: Record<string, unknown>) {
  const sender = await db.get<Record<string, unknown>>(
    'SELECT id, name, avatar_color, avatar_url, title, status FROM users WHERE id = ?',
    String(row.sender_id)
  );

  let replyTo = null;
  if (row.reply_to_id) {
    const r = await db.get<Record<string, unknown>>(
      'SELECT id, sender_id, content, type, is_deleted FROM messages WHERE id = ?',
      String(row.reply_to_id)
    );
    if (r) {
      const rSender = await db.get<{ name: string }>('SELECT name FROM users WHERE id = ?', String(r.sender_id));
      replyTo = {
        id: r.id,
        content: r.is_deleted ? 'Message deleted' : r.content,
        type: r.type,
        senderName: rSender?.name || 'User',
      };
    }
  }

  return {
    ...row,
    attachments: JSON.parse(String(row.attachments || '[]')),
    reactions: JSON.parse(String(row.reactions || '{}')),
    read_by: JSON.parse(String(row.read_by || '[]')),
    is_pinned: Boolean(row.is_pinned),
    is_edited: Boolean(row.is_edited),
    is_deleted: Boolean(row.is_deleted),
    sender: sender || { id: row.sender_id, name: 'Unknown', avatar_color: '#64748B' },
    replyTo,
  };
}

router.get('/conversations', async (req: AuthenticatedRequest, res) => {
  const onlyHidden = req.query.onlyHidden === '1' ? 1 : 0;
  const convs = await db.all<Record<string, unknown>>(
    `SELECT c.*, cm.unread_count, cm.muted, cm.is_favorite, cm.is_hidden, cm.request_status, cm.last_read_at
     FROM conversations c
     JOIN conversation_members cm ON cm.conversation_id = c.id
     WHERE cm.user_id = ? AND cm.is_hidden = ?
     ORDER BY cm.is_favorite DESC, c.updated_at DESC`,
    req.userId!,
    onlyHidden
  );

  const enriched = await Promise.all(
    convs.map(async (c) => {
      const members = await db.all<Record<string, unknown>>(
        `SELECT u.id, u.name, u.email, u.avatar_color, u.avatar_url, u.title, u.status, u.custom_status, u.public_key, cm.role
         FROM conversation_members cm
         JOIN users u ON u.id = cm.user_id
         WHERE cm.conversation_id = ?`,
        String(c.id)
      );

      const lastMsg = await db.get<Record<string, unknown>>(
        'SELECT * FROM messages WHERE conversation_id = ? ORDER BY created_at DESC LIMIT 1',
        String(c.id)
      );

      return {
        ...c,
        muted: Boolean(c.muted),
        is_favorite: Boolean(c.is_favorite),
        is_hidden: Boolean(c.is_hidden),
        request_status: c.request_status || 'accepted',
        members,
        lastMessage: lastMsg ? await hydrateMessage(lastMsg) : null,
      };
    })
  );

  res.json({ conversations: enriched });
});

router.post('/conversations', async (req: AuthenticatedRequest, res) => {
  const { type, name, memberIds } = req.body as {
    type?: 'dm' | 'group';
    name?: string;
    memberIds?: string[];
  };

  const uniqueMembers = Array.from(new Set([req.userId!, ...(memberIds || [])]));
  if (uniqueMembers.length < 2) {
    res.status(400).json({ error: 'Select at least one other participant' });
    return;
  }

  const convType = type || (uniqueMembers.length === 2 ? 'dm' : 'group');

  // If DM, return existing DM if present (and unhide it if it was hidden)
  if (convType === 'dm' && uniqueMembers.length === 2) {
    const otherId = uniqueMembers.find((id) => id !== req.userId)!;
    const existing = await db.get<{ id: string }>(
      `SELECT c.id FROM conversations c
       JOIN conversation_members m1 ON m1.conversation_id = c.id AND m1.user_id = ?
       JOIN conversation_members m2 ON m2.conversation_id = c.id AND m2.user_id = ?
       WHERE c.type = 'dm'`,
      req.userId!,
      otherId
    );

    if (existing) {
      await db.run(
        'UPDATE conversation_members SET is_hidden = 0 WHERE conversation_id = ? AND user_id = ?',
        existing.id,
        req.userId!
      );
      res.json({ conversationId: existing.id, existing: true });
      return;
    }
  }

  const id = `conv-${uuid().slice(0, 8)}`;
  const now = new Date().toISOString();
  const COLORS = ['#4F46E5', '#06B6D4', '#10B981', '#8B5CF6', '#F59E0B'];
  const color = COLORS[Math.floor(Math.random() * COLORS.length)];

  await db.run(
    `INSERT INTO conversations (id, type, name, avatar_color, created_by, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    id,
    convType,
    convType === 'group' ? name?.trim() || 'New Group' : '',
    color,
    req.userId!,
    now,
    now
  );

  for (const uid of uniqueMembers) {
    let reqStatus = 'accepted';
    if (convType === 'dm' && uid !== req.userId) {
      const isContact = await db.get(
        "SELECT 1 FROM contacts WHERE user_id = ? AND contact_id = ? AND status = 'accepted'",
        uid,
        req.userId!
      );
      if (!isContact) reqStatus = 'pending';
    }
    await db.run(
      'INSERT INTO conversation_members (conversation_id, user_id, role, unread_count, request_status, last_read_at) VALUES (?, ?, ?, 0, ?, ?)',
      id,
      uid,
      uid === req.userId ? 'admin' : 'member',
      reqStatus,
      now
    );
  }

  const io = req.app.get('io');
  if (io) {
    for (const uid of uniqueMembers) {
      io.to(`user:${uid}`).emit('conversation:created', { conversationId: id });
    }
  }

  res.status(201).json({ conversationId: id, existing: false });
});

router.patch('/conversations/:id', async (req: AuthenticatedRequest, res) => {
  const convId = String(req.params.id);
  const isMember = await db.get(
    'SELECT 1 FROM conversation_members WHERE conversation_id = ? AND user_id = ?',
    convId,
    req.userId!
  );
  if (!isMember) {
    res.status(403).json({ error: 'Not a member of this conversation' });
    return;
  }

  const { name, addMemberIds, removeMemberId, is_favorite, muted, is_hidden, markUnread, avatar_url, avatar_color } =
    req.body as {
      name?: string;
      addMemberIds?: string[];
      removeMemberId?: string;
      is_favorite?: boolean;
      muted?: boolean;
      is_hidden?: boolean;
      markUnread?: boolean;
      avatar_url?: string;
      avatar_color?: string;
    };
  const now = new Date().toISOString();

  if (is_favorite !== undefined) {
    await db.run(
      'UPDATE conversation_members SET is_favorite = ? WHERE conversation_id = ? AND user_id = ?',
      is_favorite ? 1 : 0,
      convId,
      req.userId!
    );
  }
  if (muted !== undefined) {
    await db.run(
      'UPDATE conversation_members SET muted = ? WHERE conversation_id = ? AND user_id = ?',
      muted ? 1 : 0,
      convId,
      req.userId!
    );
  }
  if (is_hidden !== undefined) {
    await db.run(
      'UPDATE conversation_members SET is_hidden = ? WHERE conversation_id = ? AND user_id = ?',
      is_hidden ? 1 : 0,
      convId,
      req.userId!
    );
  }
  if (markUnread) {
    await db.run(
      'UPDATE conversation_members SET unread_count = CASE WHEN unread_count < 1 THEN 1 ELSE unread_count END WHERE conversation_id = ? AND user_id = ?',
      convId,
      req.userId!
    );
  }

  const actor = await db.get<{ name: string }>('SELECT name FROM users WHERE id = ?', req.userId!);
  const actorName = actor?.name || 'Someone';
  const convRow = await db.get<{ name: string; type: string }>('SELECT name, type FROM conversations WHERE id = ?', convId);
  const systemEvents: Array<{ text: string; notifTitle: string; extraNotifyIds?: string[] }> = [];

  if (name !== undefined && name.trim() && name.trim() !== convRow?.name) {
    await db.run('UPDATE conversations SET name = ?, updated_at = ? WHERE id = ?', name.trim(), now, convId);
    systemEvents.push({
      text: `${actorName} renamed the group to "${name.trim()}"`,
      notifTitle: 'Group renamed',
    });
  }
  if (avatar_url !== undefined || avatar_color !== undefined) {
    await db.run(
      'UPDATE conversations SET avatar_url = COALESCE(?, avatar_url), avatar_color = COALESCE(?, avatar_color), updated_at = ? WHERE id = ?',
      avatar_url !== undefined ? avatar_url : null,
      avatar_color !== undefined ? avatar_color : null,
      now,
      convId
    );
    systemEvents.push({
      text: `${actorName} updated the group icon`,
      notifTitle: 'Group icon updated',
    });
  }
  if (Array.isArray(addMemberIds) && addMemberIds.length > 0) {
    const addedNames: string[] = [];
    for (const uid of addMemberIds) {
      const info = await db.run(
        'INSERT OR IGNORE INTO conversation_members (conversation_id, user_id, role, unread_count, last_read_at) VALUES (?, ?, ?, 0, ?)',
        convId,
        uid,
        'member',
        now
      );
      if (info.changes > 0) {
        const u = await db.get<{ name: string }>('SELECT name FROM users WHERE id = ?', uid);
        if (u?.name) addedNames.push(u.name);
      }
    }
    if (addedNames.length > 0) {
      systemEvents.push({
        text: `${actorName} added ${addedNames.join(', ')} to the group`,
        notifTitle: 'Added to group',
        extraNotifyIds: addMemberIds,
      });
    }
  }
  if (removeMemberId) {
    const targetUser = await db.get<{ name: string }>('SELECT name FROM users WHERE id = ?', removeMemberId);
    const delInfo = await db.run(
      'DELETE FROM conversation_members WHERE conversation_id = ? AND user_id = ?',
      convId,
      removeMemberId
    );
    if (delInfo.changes > 0) {
      const label =
        removeMemberId === req.userId
          ? `${actorName} left the group`
          : `${actorName} removed ${targetUser?.name || 'a member'} from the group`;
      systemEvents.push({
        text: label,
        notifTitle: 'Group updated',
        extraNotifyIds: [removeMemberId],
      });
    }
  }

  const members = await db.all<{ user_id: string }>(
    'SELECT user_id FROM conversation_members WHERE conversation_id = ?',
    convId
  );
  const io = req.app.get('io');

  for (const ev of systemEvents) {
    const sysMsgId = `m-${uuid().slice(0, 8)}`;
    await db.run(
      `INSERT INTO messages (id, conversation_id, sender_id, content, type, attachments, read_by, created_at, updated_at)
       VALUES (?, ?, ?, ?, 'system', '[]', ?, ?, ?)`,
      sysMsgId,
      convId,
      req.userId!,
      ev.text,
      JSON.stringify([req.userId!]),
      now,
      now
    );
    await db.run('UPDATE conversations SET updated_at = ? WHERE id = ?', now, convId);
    const sysRaw = (await db.get<Record<string, unknown>>('SELECT * FROM messages WHERE id = ?', sysMsgId))!;
    const sysHydrated = await hydrateMessage(sysRaw);

    const notifyUserIds = Array.from(new Set([...members.map((m) => m.user_id), ...(ev.extraNotifyIds || [])]));

    if (io) {
      for (const m of members) {
        io.to(`user:${m.user_id}`).emit('message:new', sysHydrated);
      }
      for (const uid of notifyUserIds) {
        if (uid === req.userId) continue;
        const notifId = `n-${uuid().slice(0, 8)}`;
        await db.run(
          `INSERT INTO notifications (id, user_id, type, title, body, link, is_read, metadata, created_at)
           VALUES (?, ?, 'group', ?, ?, ?, 0, ?, ?)`,
          notifId,
          uid,
          ev.notifTitle,
          ev.text,
          `/chat/${convId}`,
          JSON.stringify({ conversationId: convId }),
          now
        );
        io.to(`user:${uid}`).emit('notification:new', {
          id: notifId,
          type: 'group',
          title: ev.notifTitle,
          body: ev.text,
          created_at: now,
        });
      }
    }
  }

  if (io) {
    const allToRefresh = Array.from(
      new Set([...members.map((m) => m.user_id), ...(removeMemberId ? [removeMemberId] : [])])
    );
    for (const uid of allToRefresh) {
      io.to(`user:${uid}`).emit('conversation:created', { conversationId: convId });
    }
  }

  res.json({ ok: true });
});

router.post('/conversations/:id/respond', async (req: AuthenticatedRequest, res) => {
  const convId = String(req.params.id);
  const { action } = req.body as { action?: 'accept' | 'decline' | 'block' };
  const now = new Date().toISOString();

  if (action === 'accept') {
    await db.run(
      "UPDATE conversation_members SET request_status = 'accepted' WHERE conversation_id = ? AND user_id = ?",
      convId,
      req.userId!
    );
    const other = await db.get<{ user_id: string }>(
      'SELECT user_id FROM conversation_members WHERE conversation_id = ? AND user_id != ?',
      convId,
      req.userId!
    );
    if (other) {
      await db.run(
        `INSERT INTO contacts (id, user_id, contact_id, group_name, status, requester_id, created_at)
         VALUES (?, ?, ?, 'General', 'accepted', ?, ?)
         ON CONFLICT (user_id, contact_id) DO UPDATE SET status = 'accepted', requester_id = EXCLUDED.requester_id`,
        `c-${uuid().slice(0, 8)}`,
        req.userId!,
        other.user_id,
        other.user_id,
        now
      );
      await db.run(
        `INSERT INTO contacts (id, user_id, contact_id, group_name, status, requester_id, created_at)
         VALUES (?, ?, ?, 'General', 'accepted', ?, ?)
         ON CONFLICT (user_id, contact_id) DO UPDATE SET status = 'accepted', requester_id = EXCLUDED.requester_id`,
        `c-${uuid().slice(0, 8)}`,
        other.user_id,
        req.userId!,
        other.user_id,
        now
      );
    }
    res.json({ status: 'accepted' });
    return;
  }

  await db.run(
    'UPDATE conversation_members SET is_hidden = 1 WHERE conversation_id = ? AND user_id = ?',
    convId,
    req.userId!
  );
  if (action === 'block') {
    const other = await db.get<{ user_id: string }>(
      'SELECT user_id FROM conversation_members WHERE conversation_id = ? AND user_id != ?',
      convId,
      req.userId!
    );
    if (other) {
      await db.run(
        'INSERT OR IGNORE INTO blocked_users (id, user_id, blocked_id, created_at) VALUES (?, ?, ?, ?)',
        `b-${uuid().slice(0, 8)}`,
        req.userId!,
        other.user_id,
        now
      );
    }
  }
  res.json({ status: action || 'declined' });
});

router.get('/conversations/:id/messages', async (req: AuthenticatedRequest, res) => {
  const convId = String(req.params.id);
  const isMember = await db.get(
    'SELECT 1 FROM conversation_members WHERE conversation_id = ? AND user_id = ?',
    convId,
    req.userId!
  );

  if (!isMember) {
    res.status(403).json({ error: 'Not a member of this conversation' });
    return;
  }

  const rows = await db.all<Record<string, unknown>>(
    'SELECT * FROM messages WHERE conversation_id = ? AND thread_parent_id IS NULL ORDER BY created_at ASC',
    convId
  );

  res.json({ messages: await Promise.all(rows.map(hydrateMessage)) });
});

router.post('/conversations/:id/messages', async (req: AuthenticatedRequest, res) => {
  const convId = String(req.params.id);
  const isMember = await db.get(
    'SELECT 1 FROM conversation_members WHERE conversation_id = ? AND user_id = ?',
    convId,
    req.userId!
  );
  if (!isMember) {
    res.status(403).json({ error: 'Not a member of this conversation' });
    return;
  }

  const { content, type, attachments, replyToId } = req.body as {
    content?: string;
    type?: string;
    attachments?: unknown[];
    replyToId?: string;
  };

  if (!content?.trim() && (!attachments || attachments.length === 0)) {
    res.status(400).json({ error: 'Message content or attachment required' });
    return;
  }

  const id = `m-${uuid().slice(0, 8)}`;
  const now = new Date().toISOString();

  await db.run(
    `INSERT INTO messages (id, conversation_id, sender_id, content, type, attachments, reply_to_id, read_by, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    id,
    convId,
    req.userId!,
    content?.trim() || '',
    type || 'text',
    JSON.stringify(attachments || []),
    replyToId || null,
    JSON.stringify([req.userId!]),
    now,
    now
  );

  await db.run('UPDATE conversations SET updated_at = ? WHERE id = ?', now, convId);
  await db.run(
    'UPDATE conversation_members SET unread_count = unread_count + 1 WHERE conversation_id = ? AND user_id != ?',
    convId,
    req.userId!
  );

  const raw = (await db.get<Record<string, unknown>>('SELECT * FROM messages WHERE id = ?', id))!;
  const hydrated = await hydrateMessage(raw);

  const members = await db.all<{ user_id: string; is_hidden: number }>(
    'SELECT user_id, is_hidden FROM conversation_members WHERE conversation_id = ?',
    convId
  );

  const senderUser = await db.get<{ name: string }>('SELECT name FROM users WHERE id = ?', req.userId!);
  const msgText = (content || '').toLowerCase();

  const io = req.app.get('io');
  if (io) {
    for (const m of members) {
      if (m.is_hidden) continue;
      io.to(`user:${m.user_id}`).emit('message:new', hydrated);

      if (m.user_id !== req.userId && msgText.includes('@')) {
        const memUser = await db.get<{ name: string }>('SELECT name FROM users WHERE id = ?', m.user_id);
        const isMentioned =
          msgText.includes('@everyone') || (memUser && msgText.includes(`@${memUser.name.toLowerCase()}`));
        if (isMentioned) {
          const notifId = `n-${uuid().slice(0, 8)}`;
          const body = `${senderUser?.name || 'Someone'} mentioned you: ${(content || '').slice(0, 80)}`;
          await db.run(
            `INSERT INTO notifications (id, user_id, type, title, body, link, is_read, metadata, created_at)
             VALUES (?, ?, 'mention', 'You were mentioned', ?, ?, 0, ?, ?)`,
            notifId,
            m.user_id,
            body,
            `/chat/${convId}`,
            JSON.stringify({ conversationId: convId }),
            now
          );
          io.to(`user:${m.user_id}`).emit('notification:new', {
            id: notifId,
            type: 'mention',
            title: 'You were mentioned',
            body,
            created_at: now,
          });
        }
      }
    }
  }

  res.status(201).json({ message: hydrated });
});

router.post('/conversations/:id/read', async (req: AuthenticatedRequest, res) => {
  const convId = String(req.params.id);
  const now = new Date().toISOString();
  await db.run(
    'UPDATE conversation_members SET unread_count = 0, last_read_at = ? WHERE conversation_id = ? AND user_id = ?',
    now,
    convId,
    req.userId!
  );

  const unreadMsgs = await db.all<{ id: string; read_by: string }>(
    'SELECT id, read_by FROM messages WHERE conversation_id = ?',
    convId
  );
  for (const m of unreadMsgs) {
    const arr = JSON.parse(m.read_by || '[]') as string[];
    if (!arr.includes(req.userId!)) {
      arr.push(req.userId!);
      await db.run('UPDATE messages SET read_by = ? WHERE id = ?', JSON.stringify(arr), m.id);
    }
  }

  const io = req.app.get('io');
  if (io) {
    io.to(`conv:${req.params.id}`).emit('conversation:read', {
      conversationId: req.params.id,
      userId: req.userId,
    });
  }
  res.json({ ok: true });
});

router.patch('/messages/:id', async (req: AuthenticatedRequest, res) => {
  const msgId = String(req.params.id);
  const { content } = req.body as { content?: string };
  const msg = await db.get<Record<string, unknown>>('SELECT * FROM messages WHERE id = ?', msgId);
  if (!msg || msg.sender_id !== req.userId) {
    res.status(403).json({ error: 'Cannot edit this message' });
    return;
  }
  const now = new Date().toISOString();
  await db.run('UPDATE messages SET content = ?, is_edited = 1, updated_at = ? WHERE id = ?', content?.trim() || '', now, msgId);
  const updated = await hydrateMessage((await db.get<Record<string, unknown>>('SELECT * FROM messages WHERE id = ?', msgId))!);
  const io = req.app.get('io');
  if (io) {
    if (msg.conversation_id) io.to(`conv:${msg.conversation_id}`).emit('message:updated', updated);
    if (msg.channel_id) io.to(`chan:${msg.channel_id}`).emit('message:updated', updated);
  }
  res.json({ message: updated });
});

router.delete('/messages/:id', async (req: AuthenticatedRequest, res) => {
  const msgId = String(req.params.id);
  const msg = await db.get<Record<string, unknown>>('SELECT * FROM messages WHERE id = ?', msgId);
  if (!msg || msg.sender_id !== req.userId) {
    res.status(403).json({ error: 'Cannot delete this message' });
    return;
  }
  const now = new Date().toISOString();
  await db.run(
    "UPDATE messages SET content = 'This message was deleted', is_deleted = 1, attachments = '[]', updated_at = ? WHERE id = ?",
    now,
    msgId
  );
  const updated = await hydrateMessage((await db.get<Record<string, unknown>>('SELECT * FROM messages WHERE id = ?', msgId))!);
  const io = req.app.get('io');
  if (io) {
    if (msg.conversation_id) io.to(`conv:${msg.conversation_id}`).emit('message:updated', updated);
    if (msg.channel_id) io.to(`chan:${msg.channel_id}`).emit('message:updated', updated);
  }
  res.json({ message: updated });
});

router.post('/messages/bulk-delete', async (req: AuthenticatedRequest, res) => {
  const { messageIds } = req.body as { messageIds?: string[] };
  if (!Array.isArray(messageIds) || messageIds.length === 0) {
    res.status(400).json({ error: 'messageIds array is required' });
    return;
  }

  const now = new Date().toISOString();
  const io = req.app.get('io');
  const deletedIds: string[] = [];

  for (const rawId of messageIds) {
    const msgId = String(rawId);
    const msg = await db.get<Record<string, unknown>>('SELECT * FROM messages WHERE id = ?', msgId);
    if (!msg || msg.sender_id !== req.userId) continue;

    await db.run(
      "UPDATE messages SET content = 'This message was deleted', is_deleted = 1, attachments = '[]', updated_at = ? WHERE id = ?",
      now,
      msgId
    );
    deletedIds.push(msgId);
    const updated = await hydrateMessage((await db.get<Record<string, unknown>>('SELECT * FROM messages WHERE id = ?', msgId))!);
    if (io) {
      if (msg.conversation_id) io.to(`conv:${msg.conversation_id}`).emit('message:updated', updated);
      if (msg.channel_id) io.to(`chan:${msg.channel_id}`).emit('message:updated', updated);
    }
  }

  res.json({ deletedIds });
});

router.post('/messages/:id/react', async (req: AuthenticatedRequest, res) => {
  const msgId = String(req.params.id);
  const { emoji } = req.body as { emoji?: string };
  if (!emoji) {
    res.status(400).json({ error: 'Emoji required' });
    return;
  }
  const msg = await db.get<Record<string, unknown>>('SELECT * FROM messages WHERE id = ?', msgId);
  if (!msg) {
    res.status(404).json({ error: 'Message not found' });
    return;
  }
  const reactions = JSON.parse(String(msg.reactions || '{}')) as Record<string, string[]>;
  const list = reactions[emoji] || [];
  if (list.includes(req.userId!)) {
    reactions[emoji] = list.filter((u) => u !== req.userId);
    if (reactions[emoji].length === 0) delete reactions[emoji];
  } else {
    reactions[emoji] = [...list, req.userId!];
  }

  await db.run('UPDATE messages SET reactions = ? WHERE id = ?', JSON.stringify(reactions), msgId);
  const updated = await hydrateMessage((await db.get<Record<string, unknown>>('SELECT * FROM messages WHERE id = ?', msgId))!);
  const io = req.app.get('io');
  if (io) {
    if (msg.conversation_id) io.to(`conv:${msg.conversation_id}`).emit('message:updated', updated);
    if (msg.channel_id) io.to(`chan:${msg.channel_id}`).emit('message:updated', updated);
  }
  res.json({ message: updated });
});

router.post('/messages/:id/pin', async (req: AuthenticatedRequest, res) => {
  const msgId = String(req.params.id);
  const msg = await db.get<Record<string, unknown>>('SELECT * FROM messages WHERE id = ?', msgId);
  if (!msg) {
    res.status(404).json({ error: 'Message not found' });
    return;
  }
  const nextPinned = msg.is_pinned ? 0 : 1;
  await db.run('UPDATE messages SET is_pinned = ? WHERE id = ?', nextPinned, msgId);
  const updated = await hydrateMessage((await db.get<Record<string, unknown>>('SELECT * FROM messages WHERE id = ?', msgId))!);
  const io = req.app.get('io');
  if (io) {
    if (msg.conversation_id) io.to(`conv:${msg.conversation_id}`).emit('message:updated', updated);
    if (msg.channel_id) io.to(`chan:${msg.channel_id}`).emit('message:updated', updated);
  }
  res.json({ message: updated });
});

router.post('/messages/:id/forward', async (req: AuthenticatedRequest, res) => {
  const { targetConversationId } = req.body as { targetConversationId?: string };
  const orig = await db.get<Record<string, unknown>>('SELECT * FROM messages WHERE id = ?', String(req.params.id));
  if (!orig || !targetConversationId) {
    res.status(400).json({ error: 'Original message and targetConversationId required' });
    return;
  }
  const origSender = await db.get<{ name: string }>('SELECT name FROM users WHERE id = ?', String(orig.sender_id));
  const newId = `m-${uuid().slice(0, 8)}`;
  const now = new Date().toISOString();

  await db.run(
    `INSERT INTO messages (id, conversation_id, sender_id, content, type, attachments, forwarded_from, read_by, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    newId,
    targetConversationId,
    req.userId!,
    String(orig.content || ''),
    String(orig.type || 'text'),
    String(orig.attachments || '[]'),
    origSender?.name || 'Forwarded',
    JSON.stringify([req.userId!]),
    now,
    now
  );
  await db.run('UPDATE conversations SET updated_at = ? WHERE id = ?', now, targetConversationId);

  const hydrated = await hydrateMessage((await db.get<Record<string, unknown>>('SELECT * FROM messages WHERE id = ?', newId))!);
  const members = await db.all<{ user_id: string }>(
    'SELECT user_id FROM conversation_members WHERE conversation_id = ?',
    targetConversationId
  );
  const io = req.app.get('io');
  if (io) {
    for (const m of members) {
      io.to(`user:${m.user_id}`).emit('message:new', hydrated);
    }
  }
  res.status(201).json({ message: hydrated });
});

router.get('/search', async (req: AuthenticatedRequest, res) => {
  const q = String(req.query.q || '').trim().toLowerCase();
  if (!q) {
    res.json({ results: [] });
    return;
  }
  const rows = await db.all<Record<string, unknown>>(
    `SELECT m.* FROM messages m
     LEFT JOIN conversation_members cm ON cm.conversation_id = m.conversation_id AND cm.user_id = ?
     WHERE m.is_deleted = 0 AND LOWER(m.content) LIKE ? AND (cm.user_id IS NOT NULL OR m.channel_id IS NOT NULL)
     ORDER BY m.created_at DESC LIMIT 30`,
    req.userId!,
    `%${q}%`
  );

  res.json({ results: await Promise.all(rows.map(hydrateMessage)) });
});

export default router;
