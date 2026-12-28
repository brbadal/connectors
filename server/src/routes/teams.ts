import { Router } from 'express';
import { v4 as uuid } from 'uuid';
import { db } from '../db/database.js';
import { requireAuth, type AuthenticatedRequest } from '../utils/auth.js';

const router = Router();
router.use(requireAuth);

function hydrateChannelMessage(row: Record<string, unknown>) {
  const sender = db
    .prepare('SELECT id, name, avatar_color, title, status FROM users WHERE id = ?')
    .get(String(row.sender_id)) as Record<string, unknown> | undefined;
  const threadCountRow = db
    .prepare('SELECT COUNT(*) as cnt FROM messages WHERE thread_parent_id = ? AND is_deleted = 0')
    .get(String(row.id)) as { cnt: number };

  return {
    ...row,
    attachments: JSON.parse(String(row.attachments || '[]')),
    reactions: JSON.parse(String(row.reactions || '{}')),
    is_pinned: Boolean(row.is_pinned),
    is_edited: Boolean(row.is_edited),
    is_deleted: Boolean(row.is_deleted),
    threadCount: threadCountRow.cnt,
    sender: sender || { id: row.sender_id, name: 'Unknown', avatar_color: '#64748B' },
  };
}

router.get('/', (req: AuthenticatedRequest, res) => {
  const teams = db
    .prepare(
      `SELECT t.*, tm.role as my_role
       FROM teams t
       JOIN team_members tm ON tm.team_id = t.id
       WHERE tm.user_id = ?
       ORDER BY t.created_at ASC`
    )
    .all(req.userId!) as Array<Record<string, unknown>>;

  const enriched = teams.map((t) => {
    const channels = db
      .prepare('SELECT * FROM channels WHERE team_id = ? ORDER BY created_at ASC')
      .all(String(t.id)) as Array<Record<string, unknown>>;
    const members = db
      .prepare(
        `SELECT u.id, u.name, u.email, u.avatar_color, u.title, u.status, tm.role
         FROM team_members tm
         JOIN users u ON u.id = tm.user_id
         WHERE tm.team_id = ?`
      )
      .all(String(t.id));
    return { ...t, is_public: Boolean(t.is_public), channels, members };
  });

  res.json({ teams: enriched });
});

router.post('/', (req: AuthenticatedRequest, res) => {
  const { name, description, isPublic, memberIds } = req.body as {
    name?: string;
    description?: string;
    isPublic?: boolean;
    memberIds?: string[];
  };

  if (!name?.trim()) {
    res.status(400).json({ error: 'Team name is required' });
    return;
  }

  const teamId = `t-${uuid().slice(0, 8)}`;
  const now = new Date().toISOString();
  const COLORS = ['#4F46E5', '#06B6D4', '#10B981', '#8B5CF6', '#F59E0B'];
  const color = COLORS[Math.floor(Math.random() * COLORS.length)];

  db.prepare(`
    INSERT INTO teams (id, name, description, avatar_color, is_public, created_by, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(teamId, name.trim(), description?.trim() || '', color, isPublic !== false ? 1 : 0, req.userId!, now);

  const uniqueMembers = Array.from(new Set([req.userId!, ...(memberIds || [])]));
  const insertMem = db.prepare('INSERT INTO team_members (team_id, user_id, role, joined_at) VALUES (?, ?, ?, ?)');
  for (const uid of uniqueMembers) {
    insertMem.run(teamId, uid, uid === req.userId ? 'owner' : 'member', now);
  }

  // Default #general channel
  const chId = `ch-${uuid().slice(0, 8)}`;
  db.prepare(`
    INSERT INTO channels (id, team_id, name, description, type, created_by, created_at)
    VALUES (?, ?, 'general', 'General team discussions and announcements', 'public', ?, ?)
  `).run(chId, teamId, req.userId!, now);

  res.status(201).json({ teamId, defaultChannelId: chId });
});

router.patch('/:id', (req: AuthenticatedRequest, res) => {
  const teamId = String(req.params.id);
  const { name, description } = req.body as { name?: string; description?: string };
  const existing = db.prepare('SELECT * FROM teams WHERE id = ?').get(teamId) as Record<string, unknown> | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Team not found' });
    return;
  }
  db.prepare('UPDATE teams SET name = ?, description = ? WHERE id = ?').run(
    name?.trim() || String(existing.name),
    description !== undefined ? description.trim() : String(existing.description || ''),
    teamId
  );
  res.json({ ok: true });
});

router.post('/:id/members', (req: AuthenticatedRequest, res) => {
  const teamId = String(req.params.id);
  const { userId, role } = req.body as { userId?: string; role?: string };
  if (!userId) {
    res.status(400).json({ error: 'userId required' });
    return;
  }
  const now = new Date().toISOString();
  db.prepare('INSERT OR REPLACE INTO team_members (team_id, user_id, role, joined_at) VALUES (?, ?, ?, ?)').run(
    teamId,
    userId,
    role || 'member',
    now
  );

  const team = db.prepare('SELECT name FROM teams WHERE id = ?').get(teamId) as { name: string } | undefined;
  const notifId = `n-${uuid().slice(0, 8)}`;
  db.prepare(`
    INSERT INTO notifications (id, user_id, type, title, body, link, is_read, metadata, created_at)
    VALUES (?, ?, 'team_invite', ?, ?, '/teams', 0, ?, ?)
  `).run(notifId, userId, 'Added to team', `You were added to ${team?.name || 'a team'}`, JSON.stringify({ teamId: req.params.id }), now);

  const io = req.app.get('io');
  if (io) {
    io.to(`user:${userId}`).emit('notification:new', {
      id: notifId,
      type: 'team_invite',
      title: 'Added to team',
      body: `You were added to ${team?.name || 'a team'}`,
      created_at: now,
    });
  }
  res.json({ ok: true });
});

router.delete('/:id/members/:userId', (req: AuthenticatedRequest, res) => {
  db.prepare('DELETE FROM team_members WHERE team_id = ? AND user_id = ?').run(String(req.params.id), String(req.params.userId));
  res.json({ ok: true });
});

router.post('/:id/channels', (req: AuthenticatedRequest, res) => {
  const teamId = String(req.params.id);
  const { name, description, type } = req.body as { name?: string; description?: string; type?: 'public' | 'private' };
  if (!name?.trim()) {
    res.status(400).json({ error: 'Channel name required' });
    return;
  }
  const chId = `ch-${uuid().slice(0, 8)}`;
  const now = new Date().toISOString();
  const slug = name.trim().toLowerCase().replace(/\s+/g, '-');
  db.prepare(`
    INSERT INTO channels (id, team_id, name, description, type, created_by, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(chId, teamId, slug, description?.trim() || '', type || 'public', req.userId!, now);

  res.status(201).json({ channel: { id: chId, team_id: teamId, name: slug, description: description || '', type: type || 'public', created_at: now } });
});

router.get('/channels/:channelId/messages', (req: AuthenticatedRequest, res) => {
  const rows = db
    .prepare('SELECT * FROM messages WHERE channel_id = ? AND thread_parent_id IS NULL ORDER BY created_at ASC')
    .all(String(req.params.channelId)) as Array<Record<string, unknown>>;

  res.json({ messages: rows.map(hydrateChannelMessage) });
});

router.post('/channels/:channelId/messages', (req: AuthenticatedRequest, res) => {
  const channelId = String(req.params.channelId);
  const { content, type, attachments, threadParentId } = req.body as {
    content?: string;
    type?: string;
    attachments?: unknown[];
    threadParentId?: string;
  };
  if (!content?.trim() && (!attachments || attachments.length === 0)) {
    res.status(400).json({ error: 'Content required' });
    return;
  }

  const id = `m-${uuid().slice(0, 8)}`;
  const now = new Date().toISOString();

  db.prepare(`
    INSERT INTO messages (id, channel_id, thread_parent_id, sender_id, content, type, attachments, read_by, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id,
    channelId,
    threadParentId || null,
    req.userId!,
    content?.trim() || '',
    type || 'text',
    JSON.stringify(attachments || []),
    JSON.stringify([req.userId!]),
    now,
    now
  );

  const hydrated = hydrateChannelMessage(db.prepare('SELECT * FROM messages WHERE id = ?').get(id) as Record<string, unknown>);
  const io = req.app.get('io');
  if (io) {
    io.to(`chan:${channelId}`).emit('channel:message', hydrated);
  }
  res.status(201).json({ message: hydrated });
});

router.get('/channels/:channelId/threads/:parentId', (req: AuthenticatedRequest, res) => {
  const parentId = String(req.params.parentId);
  const parent = db.prepare('SELECT * FROM messages WHERE id = ?').get(parentId) as Record<string, unknown> | undefined;
  const replies = db
    .prepare('SELECT * FROM messages WHERE thread_parent_id = ? ORDER BY created_at ASC')
    .all(parentId) as Array<Record<string, unknown>>;

  res.json({
    parent: parent ? hydrateChannelMessage(parent) : null,
    replies: replies.map(hydrateChannelMessage),
  });
});

export default router;
