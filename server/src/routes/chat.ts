import { Router } from 'express';
import { v4 as uuid } from 'uuid';
import { db } from '../db/database.js';
import { requireAuth, type AuthenticatedRequest } from '../utils/auth.js';

const router = Router();
router.use(requireAuth);

function hydrateMessage(row: Record<string, unknown>) {
  const sender = db
    .prepare('SELECT id, name, avatar_color, avatar_url, title, status FROM users WHERE id = ?')
    .get(String(row.sender_id)) as Record<string, unknown> | undefined;

  let replyTo = null;
  if (row.reply_to_id) {
    const r = db
      .prepare('SELECT id, sender_id, content, type, is_deleted FROM messages WHERE id = ?')
      .get(String(row.reply_to_id)) as Record<string, unknown> | undefined;
    if (r) {
      const rSender = db.prepare('SELECT name FROM users WHERE id = ?').get(String(r.sender_id)) as { name: string } | undefined;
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

router.get('/conversations', (req: AuthenticatedRequest, res) => {
  const convs = db
    .prepare(
      `SELECT c.*, cm.unread_count, cm.muted, cm.is_favorite, cm.is_hidden, cm.request_status, cm.last_read_at
       FROM conversations c
       JOIN conversation_members cm ON cm.conversation_id = c.id
       WHERE cm.user_id = ? AND cm.is_hidden = 0
       ORDER BY cm.is_favorite DESC, c.updated_at DESC`
    )
    .all(req.userId!) as Array<Record<string, unknown>>;

  const enriched = convs.map((c) => {
    const members = db
      .prepare(
        `SELECT u.id, u.name, u.email, u.avatar_color, u.avatar_url, u.title, u.status, u.custom_status, u.public_key, cm.role
         FROM conversation_members cm
         JOIN users u ON u.id = cm.user_id
         WHERE cm.conversation_id = ?`
      )
      .all(String(c.id)) as Array<Record<string, unknown>>;

    const lastMsg = db
      .prepare('SELECT * FROM messages WHERE conversation_id = ? ORDER BY created_at DESC LIMIT 1')
      .get(String(c.id)) as Record<string, unknown> | undefined;

    return {
      ...c,
      muted: Boolean(c.muted),
      is_favorite: Boolean(c.is_favorite),
      is_hidden: Boolean(c.is_hidden),
      members,
      lastMessage: lastMsg ? hydrateMessage(lastMsg) : null,
    };
  });

  res.json({ conversations: enriched });
});

router.post('/conversations', (req: AuthenticatedRequest, res) => {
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

  // If DM, return existing DM if present
  if (convType === 'dm' && uniqueMembers.length === 2) {
    const otherId = uniqueMembers.find((id) => id !== req.userId)!;
    const existing = db
      .prepare(
        `SELECT c.id FROM conversations c
         JOIN conversation_members m1 ON m1.conversation_id = c.id AND m1.user_id = ?
         JOIN conversation_members m2 ON m2.conversation_id = c.id AND m2.user_id = ?
         WHERE c.type = 'dm'`
      )
      .get(req.userId!, otherId) as { id: string } | undefined;

    if (existing) {
      db.prepare('UPDATE conversation_members SET is_hidden = 0 WHERE conversation_id = ? AND user_id = ?').run(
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

  db.prepare(`
    INSERT INTO conversations (id, type, name, avatar_color, created_by, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(id, convType, convType === 'group' ? name?.trim() || 'New Group' : '', color, req.userId!, now, now);

  const insertMem = db.prepare(
    'INSERT INTO conversation_members (conversation_id, user_id, role, unread_count, request_status, last_read_at) VALUES (?, ?, ?, 0, ?, ?)'
  );
  for (const uid of uniqueMembers) {
    let reqStatus = 'accepted';
    if (convType === 'dm' && uid !== req.userId) {
      const isContact = db
        .prepare("SELECT 1 FROM contacts WHERE user_id = ? AND contact_id = ? AND status = 'accepted'")
        .get(uid, req.userId!);
      if (!isContact) reqStatus = 'pending';
    }
    insertMem.run(id, uid, uid === req.userId ? 'admin' : 'member', reqStatus, now);
  }

  const io = req.app.get('io');
  if (io) {
    for (const uid of uniqueMembers) {
      io.to(`user:${uid}`).emit('conversation:created', { conversationId: id });
    }
  }

  res.status(201).json({ conversationId: id, existing: false });
});

router.patch('/conversations/:id', (req: AuthenticatedRequest, res) => {
  const convId = String(req.params.id);
  const isMember = db
    .prepare('SELECT 1 FROM conversation_members WHERE conversation_id = ? AND user_id = ?')
    .get(convId, req.userId!);
  if (!isMember) {
    res.status(403).json({ error: 'Not a member of this conversation' });
    return;
  }

  const { name, addMemberIds, removeMemberId, is_favorite, muted, is_hidden, markUnread } = req.body as {
    name?: string;
    addMemberIds?: string[];
    removeMemberId?: string;
    is_favorite?: boolean;
    muted?: boolean;
    is_hidden?: boolean;
    markUnread?: boolean;
  };
  const now = new Date().toISOString();

  if (is_favorite !== undefined) {
    db.prepare('UPDATE conversation_members SET is_favorite = ? WHERE conversation_id = ? AND user_id = ?').run(
      is_favorite ? 1 : 0,
      convId,
      req.userId!
    );
  }
  if (muted !== undefined) {
    db.prepare('UPDATE conversation_members SET muted = ? WHERE conversation_id = ? AND user_id = ?').run(
      muted ? 1 : 0,
      convId,
      req.userId!
    );
  }
  if (is_hidden !== undefined) {
    db.prepare('UPDATE conversation_members SET is_hidden = ? WHERE conversation_id = ? AND user_id = ?').run(
      is_hidden ? 1 : 0,
      convId,
      req.userId!
    );
  }
  if (markUnread) {
    db.prepare('UPDATE conversation_members SET unread_count = MAX(unread_count, 1) WHERE conversation_id = ? AND user_id = ?').run(
      convId,
      req.userId!
    );
  }

  const actor = db.prepare('SELECT name FROM users WHERE id = ?').get(req.userId!) as { name: string } | undefined;
  const actorName = actor?.name || 'Someone';
  const convRow = db.prepare('SELECT name, type FROM conversations WHERE id = ?').get(convId) as
    | { name: string; type: string }
    | undefined;
  const systemEvents: Array<{ text: string; notifTitle: string; extraNotifyIds?: string[] }> = [];

  if (name !== undefined && name.trim() && name.trim() !== convRow?.name) {
    db.prepare('UPDATE conversations SET name = ?, updated_at = ? WHERE id = ?').run(name.trim(), now, convId);
    systemEvents.push({
      text: `${actorName} renamed the group to "${name.trim()}"`,
      notifTitle: 'Group renamed',
    });
  }
  if (Array.isArray(addMemberIds) && addMemberIds.length > 0) {
    const insertMem = db.prepare(
      'INSERT OR IGNORE INTO conversation_members (conversation_id, user_id, role, unread_count, last_read_at) VALUES (?, ?, ?, 0, ?)'
    );
    const addedNames: string[] = [];
    for (const uid of addMemberIds) {
      const info = insertMem.run(convId, uid, 'member', now);
      if (info.changes > 0) {
        const u = db.prepare('SELECT name FROM users WHERE id = ?').get(uid) as { name: string } | undefined;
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
    const targetUser = db.prepare('SELECT name FROM users WHERE id = ?').get(removeMemberId) as { name: string } | undefined;
    const delInfo = db
      .prepare('DELETE FROM conversation_members WHERE conversation_id = ? AND user_id = ?')
      .run(convId, removeMemberId);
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

  const members = db
    .prepare('SELECT user_id FROM conversation_members WHERE conversation_id = ?')
    .all(convId) as Array<{ user_id: string }>;
  const io = req.app.get('io');

  for (const ev of systemEvents) {
    const sysMsgId = `m-${uuid().slice(0, 8)}`;
    db.prepare(`
      INSERT INTO messages (id, conversation_id, sender_id, content, type, attachments, read_by, created_at, updated_at)
      VALUES (?, ?, ?, ?, 'system', '[]', ?, ?, ?)
    `).run(sysMsgId, convId, req.userId!, ev.text, JSON.stringify([req.userId!]), now, now);
    db.prepare('UPDATE conversations SET updated_at = ? WHERE id = ?').run(now, convId);
    const sysRaw = db.prepare('SELECT * FROM messages WHERE id = ?').get(sysMsgId) as Record<string, unknown>;
    const sysHydrated = hydrateMessage(sysRaw);

    const notifyUserIds = Array.from(
      new Set([...members.map((m) => m.user_id), ...(ev.extraNotifyIds || [])])
    );

    if (io) {
      for (const m of members) {
        io.to(`user:${m.user_id}`).emit('message:new', sysHydrated);
      }
      for (const uid of notifyUserIds) {
        if (uid === req.userId) continue;
        const notifId = `n-${uuid().slice(0, 8)}`;
        db.prepare(`
          INSERT INTO notifications (id, user_id, type, title, body, link, is_read, metadata, created_at)
          VALUES (?, ?, 'group', ?, ?, ?, 0, ?, ?)
        `).run(notifId, uid, ev.notifTitle, ev.text, `/chat/${convId}`, JSON.stringify({ conversationId: convId }), now);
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

router.post('/conversations/:id/respond', (req: AuthenticatedRequest, res) => {
  const convId = String(req.params.id);
  const { action } = req.body as { action?: 'accept' | 'decline' | 'block' };
  const now = new Date().toISOString();

  if (action === 'accept') {
    db.prepare("UPDATE conversation_members SET request_status = 'accepted' WHERE conversation_id = ? AND user_id = ?").run(
      convId,
      req.userId!
    );
    const other = db
      .prepare('SELECT user_id FROM conversation_members WHERE conversation_id = ? AND user_id != ?')
      .get(convId, req.userId!) as { user_id: string } | undefined;
    if (other) {
      db.prepare(`
        INSERT OR REPLACE INTO contacts (id, user_id, contact_id, group_name, status, requester_id, created_at)
        VALUES (?, ?, ?, 'General', 'accepted', ?, ?)
      `).run(`c-${uuid().slice(0, 8)}`, req.userId!, other.user_id, other.user_id, now);
      db.prepare(`
        INSERT OR REPLACE INTO contacts (id, user_id, contact_id, group_name, status, requester_id, created_at)
        VALUES (?, ?, ?, 'General', 'accepted', ?, ?)
      `).run(`c-${uuid().slice(0, 8)}`, other.user_id, req.userId!, other.user_id, now);
    }
    res.json({ status: 'accepted' });
    return;
  }

  db.prepare('UPDATE conversation_members SET is_hidden = 1 WHERE conversation_id = ? AND user_id = ?').run(convId, req.userId!);
  if (action === 'block') {
    const other = db
      .prepare('SELECT user_id FROM conversation_members WHERE conversation_id = ? AND user_id != ?')
      .get(convId, req.userId!) as { user_id: string } | undefined;
    if (other) {
      db.prepare('INSERT OR IGNORE INTO blocked_users (id, user_id, blocked_id, created_at) VALUES (?, ?, ?, ?)').run(
        `b-${uuid().slice(0, 8)}`,
        req.userId!,
        other.user_id,
        now
      );
    }
  }
  res.json({ status: action || 'declined' });
});

router.get('/conversations/:id/messages', (req: AuthenticatedRequest, res) => {
  const convId = String(req.params.id);
  const isMember = db
    .prepare('SELECT 1 FROM conversation_members WHERE conversation_id = ? AND user_id = ?')
    .get(convId, req.userId!);

  if (!isMember) {
    res.status(403).json({ error: 'Not a member of this conversation' });
    return;
  }

  const rows = db
    .prepare('SELECT * FROM messages WHERE conversation_id = ? AND thread_parent_id IS NULL ORDER BY created_at ASC')
    .all(convId) as Array<Record<string, unknown>>;

  res.json({ messages: rows.map(hydrateMessage) });
});

router.post('/conversations/:id/messages', (req: AuthenticatedRequest, res) => {
  const convId = String(req.params.id);
  const isMember = db
    .prepare('SELECT 1 FROM conversation_members WHERE conversation_id = ? AND user_id = ?')
    .get(convId, req.userId!);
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

  db.prepare(`
    INSERT INTO messages (id, conversation_id, sender_id, content, type, attachments, reply_to_id, read_by, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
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

  db.prepare('UPDATE conversations SET updated_at = ? WHERE id = ?').run(now, convId);
  db.prepare('UPDATE conversation_members SET unread_count = unread_count + 1 WHERE conversation_id = ? AND user_id != ?').run(
    convId,
    req.userId!
  );

  const raw = db.prepare('SELECT * FROM messages WHERE id = ?').get(id) as Record<string, unknown>;
  const hydrated = hydrateMessage(raw);

  const members = db
    .prepare('SELECT user_id FROM conversation_members WHERE conversation_id = ?')
    .all(convId) as Array<{ user_id: string }>;

  const senderUser = db.prepare('SELECT name FROM users WHERE id = ?').get(req.userId!) as { name: string } | undefined;
  const msgText = (content || '').toLowerCase();

  const io = req.app.get('io');
  if (io) {
    for (const m of members) {
      io.to(`user:${m.user_id}`).emit('message:new', hydrated);

      if (m.user_id !== req.userId && msgText.includes('@')) {
        const memUser = db.prepare('SELECT name FROM users WHERE id = ?').get(m.user_id) as { name: string } | undefined;
        const isMentioned =
          msgText.includes('@everyone') ||
          (memUser && msgText.includes(`@${memUser.name.toLowerCase()}`));
        if (isMentioned) {
          const notifId = `n-${uuid().slice(0, 8)}`;
          const body = `${senderUser?.name || 'Someone'} mentioned you: ${(content || '').slice(0, 80)}`;
          db.prepare(`
            INSERT INTO notifications (id, user_id, type, title, body, link, is_read, metadata, created_at)
            VALUES (?, ?, 'mention', 'You were mentioned', ?, ?, 0, ?, ?)
          `).run(notifId, m.user_id, body, `/chat/${convId}`, JSON.stringify({ conversationId: convId }), now);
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

router.post('/conversations/:id/read', (req: AuthenticatedRequest, res) => {
  const convId = String(req.params.id);
  const now = new Date().toISOString();
  db.prepare('UPDATE conversation_members SET unread_count = 0, last_read_at = ? WHERE conversation_id = ? AND user_id = ?').run(
    now,
    convId,
    req.userId!
  );

  const unreadMsgs = db
    .prepare('SELECT id, read_by FROM messages WHERE conversation_id = ?')
    .all(convId) as Array<{ id: string; read_by: string }>;
  const updateRead = db.prepare('UPDATE messages SET read_by = ? WHERE id = ?');
  for (const m of unreadMsgs) {
    const arr = JSON.parse(m.read_by || '[]') as string[];
    if (!arr.includes(req.userId!)) {
      arr.push(req.userId!);
      updateRead.run(JSON.stringify(arr), m.id);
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

router.post('/conversations/:id/respond', (req: AuthenticatedRequest, res) => {
  const convId = String(req.params.id);
  const { action } = req.body as { action?: 'accept' | 'decline' | 'block' };
  const now = new Date().toISOString();

  if (action === 'accept') {
    db.prepare("UPDATE conversation_members SET request_status = 'accepted' WHERE conversation_id = ? AND user_id = ?").run(
      convId,
      req.userId!
    );
    const other = db
      .prepare('SELECT user_id FROM conversation_members WHERE conversation_id = ? AND user_id != ?')
      .get(convId, req.userId!) as { user_id: string } | undefined;
    if (other) {
      db.prepare(`
        INSERT OR REPLACE INTO contacts (id, user_id, contact_id, group_name, status, requester_id, created_at)
        VALUES (?, ?, ?, 'General', 'accepted', ?, ?)
      `).run(`c-${uuid().slice(0, 8)}`, req.userId!, other.user_id, other.user_id, now);
      db.prepare(`
        INSERT OR REPLACE INTO contacts (id, user_id, contact_id, group_name, status, requester_id, created_at)
        VALUES (?, ?, ?, 'General', 'accepted', ?, ?)
      `).run(`c-${uuid().slice(0, 8)}`, other.user_id, req.userId!, other.user_id, now);
    }
    res.json({ status: 'accepted' });
    return;
  }

  db.prepare('UPDATE conversation_members SET is_hidden = 1 WHERE conversation_id = ? AND user_id = ?').run(convId, req.userId!);
  if (action === 'block') {
    const other = db
      .prepare('SELECT user_id FROM conversation_members WHERE conversation_id = ? AND user_id != ?')
      .get(convId, req.userId!) as { user_id: string } | undefined;
    if (other) {
      db.prepare('INSERT OR IGNORE INTO blocked_users (id, user_id, blocked_id, created_at) VALUES (?, ?, ?, ?)').run(
        `b-${uuid().slice(0, 8)}`,
        req.userId!,
        other.user_id,
        now
      );
    }
  }
  res.json({ status: action || 'declined' });
});

router.patch('/messages/:id', (req: AuthenticatedRequest, res) => {
  const msgId = String(req.params.id);
  const { content } = req.body as { content?: string };
  const msg = db.prepare('SELECT * FROM messages WHERE id = ?').get(msgId) as Record<string, unknown> | undefined;
  if (!msg || msg.sender_id !== req.userId) {
    res.status(403).json({ error: 'Cannot edit this message' });
    return;
  }
  const now = new Date().toISOString();
  db.prepare('UPDATE messages SET content = ?, is_edited = 1, updated_at = ? WHERE id = ?').run(
    content?.trim() || '',
    now,
    msgId
  );
  const updated = hydrateMessage(db.prepare('SELECT * FROM messages WHERE id = ?').get(msgId) as Record<string, unknown>);
  const io = req.app.get('io');
  if (io) {
    if (msg.conversation_id) io.to(`conv:${msg.conversation_id}`).emit('message:updated', updated);
    if (msg.channel_id) io.to(`chan:${msg.channel_id}`).emit('message:updated', updated);
  }
  res.json({ message: updated });
});

router.delete('/messages/:id', (req: AuthenticatedRequest, res) => {
  const msgId = String(req.params.id);
  const msg = db.prepare('SELECT * FROM messages WHERE id = ?').get(msgId) as Record<string, unknown> | undefined;
  if (!msg || msg.sender_id !== req.userId) {
    res.status(403).json({ error: 'Cannot delete this message' });
    return;
  }
  const now = new Date().toISOString();
  db.prepare("UPDATE messages SET content = 'This message was deleted', is_deleted = 1, attachments = '[]', updated_at = ? WHERE id = ?").run(
    now,
    msgId
  );
  const updated = hydrateMessage(db.prepare('SELECT * FROM messages WHERE id = ?').get(msgId) as Record<string, unknown>);
  const io = req.app.get('io');
  if (io) {
    if (msg.conversation_id) io.to(`conv:${msg.conversation_id}`).emit('message:updated', updated);
    if (msg.channel_id) io.to(`chan:${msg.channel_id}`).emit('message:updated', updated);
  }
  res.json({ message: updated });
});

router.post('/messages/bulk-delete', (req: AuthenticatedRequest, res) => {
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
    const msg = db.prepare('SELECT * FROM messages WHERE id = ?').get(msgId) as Record<string, unknown> | undefined;
    if (!msg || msg.sender_id !== req.userId) continue;

    db.prepare("UPDATE messages SET content = 'This message was deleted', is_deleted = 1, attachments = '[]', updated_at = ? WHERE id = ?").run(
      now,
      msgId
    );
    deletedIds.push(msgId);
    const updated = hydrateMessage(db.prepare('SELECT * FROM messages WHERE id = ?').get(msgId) as Record<string, unknown>);
    if (io) {
      if (msg.conversation_id) io.to(`conv:${msg.conversation_id}`).emit('message:updated', updated);
      if (msg.channel_id) io.to(`chan:${msg.channel_id}`).emit('message:updated', updated);
    }
  }

  res.json({ deletedIds });
});

router.post('/messages/:id/react', (req: AuthenticatedRequest, res) => {
  const msgId = String(req.params.id);
  const { emoji } = req.body as { emoji?: string };
  if (!emoji) {
    res.status(400).json({ error: 'Emoji required' });
    return;
  }
  const msg = db.prepare('SELECT * FROM messages WHERE id = ?').get(msgId) as Record<string, unknown> | undefined;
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

  db.prepare('UPDATE messages SET reactions = ? WHERE id = ?').run(JSON.stringify(reactions), msgId);
  const updated = hydrateMessage(db.prepare('SELECT * FROM messages WHERE id = ?').get(msgId) as Record<string, unknown>);
  const io = req.app.get('io');
  if (io) {
    if (msg.conversation_id) io.to(`conv:${msg.conversation_id}`).emit('message:updated', updated);
    if (msg.channel_id) io.to(`chan:${msg.channel_id}`).emit('message:updated', updated);
  }
  res.json({ message: updated });
});

router.post('/messages/:id/pin', (req: AuthenticatedRequest, res) => {
  const msgId = String(req.params.id);
  const msg = db.prepare('SELECT * FROM messages WHERE id = ?').get(msgId) as Record<string, unknown> | undefined;
  if (!msg) {
    res.status(404).json({ error: 'Message not found' });
    return;
  }
  const nextPinned = msg.is_pinned ? 0 : 1;
  db.prepare('UPDATE messages SET is_pinned = ? WHERE id = ?').run(nextPinned, msgId);
  const updated = hydrateMessage(db.prepare('SELECT * FROM messages WHERE id = ?').get(msgId) as Record<string, unknown>);
  const io = req.app.get('io');
  if (io) {
    if (msg.conversation_id) io.to(`conv:${msg.conversation_id}`).emit('message:updated', updated);
    if (msg.channel_id) io.to(`chan:${msg.channel_id}`).emit('message:updated', updated);
  }
  res.json({ message: updated });
});

router.post('/messages/:id/forward', (req: AuthenticatedRequest, res) => {
  const { targetConversationId } = req.body as { targetConversationId?: string };
  const orig = db.prepare('SELECT * FROM messages WHERE id = ?').get(String(req.params.id)) as Record<string, unknown> | undefined;
  if (!orig || !targetConversationId) {
    res.status(400).json({ error: 'Original message and targetConversationId required' });
    return;
  }
  const origSender = db.prepare('SELECT name FROM users WHERE id = ?').get(String(orig.sender_id)) as { name: string } | undefined;
  const newId = `m-${uuid().slice(0, 8)}`;
  const now = new Date().toISOString();

  db.prepare(`
    INSERT INTO messages (id, conversation_id, sender_id, content, type, attachments, forwarded_from, read_by, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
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
  db.prepare('UPDATE conversations SET updated_at = ? WHERE id = ?').run(now, targetConversationId);

  const hydrated = hydrateMessage(db.prepare('SELECT * FROM messages WHERE id = ?').get(newId) as Record<string, unknown>);
  const members = db
    .prepare('SELECT user_id FROM conversation_members WHERE conversation_id = ?')
    .all(targetConversationId) as Array<{ user_id: string }>;
  const io = req.app.get('io');
  if (io) {
    for (const m of members) {
      io.to(`user:${m.user_id}`).emit('message:new', hydrated);
    }
  }
  res.status(201).json({ message: hydrated });
});

router.get('/search', (req: AuthenticatedRequest, res) => {
  const q = String(req.query.q || '').trim().toLowerCase();
  if (!q) {
    res.json({ results: [] });
    return;
  }
  const rows = db
    .prepare(
      `SELECT m.* FROM messages m
       LEFT JOIN conversation_members cm ON cm.conversation_id = m.conversation_id AND cm.user_id = ?
       WHERE m.is_deleted = 0 AND LOWER(m.content) LIKE ? AND (cm.user_id IS NOT NULL OR m.channel_id IS NOT NULL)
       ORDER BY m.created_at DESC LIMIT 30`
    )
    .all(req.userId!, `%${q}%`) as Array<Record<string, unknown>>;

  res.json({ results: rows.map(hydrateMessage) });
});

export default router;
