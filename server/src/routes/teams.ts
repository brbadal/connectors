import { Router } from 'express';
import { v4 as uuid } from 'uuid';
import { db } from '../db/database.js';
import { requireAuth, type AuthenticatedRequest } from '../utils/auth.js';

const router = Router();
router.use(requireAuth);

async function hydrateChannelMessage(row: Record<string, unknown>) {
  const sender = await db.get<Record<string, unknown>>(
    'SELECT id, name, avatar_color, avatar_url, title, status FROM users WHERE id = ?',
    String(row.sender_id)
  );
  const threadCountRow = await db.get<{ cnt: number | string }>(
    'SELECT COUNT(*) as cnt FROM messages WHERE thread_parent_id = ? AND is_deleted = 0',
    String(row.id)
  );

  return {
    ...row,
    attachments: JSON.parse(String(row.attachments || '[]')),
    reactions: JSON.parse(String(row.reactions || '{}')),
    is_pinned: Boolean(row.is_pinned),
    is_edited: Boolean(row.is_edited),
    is_deleted: Boolean(row.is_deleted),
    threadCount: Number(threadCountRow?.cnt || 0),
    sender: sender || { id: row.sender_id, name: 'Unknown', avatar_color: '#64748B' },
  };
}

router.get('/', async (req: AuthenticatedRequest, res) => {
  const teams = await db.all<Record<string, unknown>>(
    `SELECT t.*, tm.role as my_role
     FROM teams t
     JOIN team_members tm ON tm.team_id = t.id
     WHERE tm.user_id = ?
     ORDER BY t.created_at ASC`,
    req.userId!
  );

  const enriched = await Promise.all(
    teams.map(async (t) => {
      const channels = await db.all<Record<string, unknown>>(
        'SELECT * FROM channels WHERE team_id = ? ORDER BY created_at ASC',
        String(t.id)
      );
      const members = await db.all(
        `SELECT u.id, u.name, u.email, u.avatar_color, u.avatar_url, u.title, u.status, tm.role
         FROM team_members tm
         JOIN users u ON u.id = tm.user_id
         WHERE tm.team_id = ?`,
        String(t.id)
      );
      return { ...t, is_public: Boolean(t.is_public), channels, members };
    })
  );

  res.json({ teams: enriched });
});

router.post('/', async (req: AuthenticatedRequest, res) => {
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

  await db.run(
    `INSERT INTO teams (id, name, description, avatar_color, is_public, created_by, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    teamId,
    name.trim(),
    description?.trim() || '',
    color,
    isPublic !== false ? 1 : 0,
    req.userId!,
    now
  );

  const uniqueMembers = Array.from(new Set([req.userId!, ...(memberIds || [])]));
  for (const uid of uniqueMembers) {
    await db.run(
      'INSERT INTO team_members (team_id, user_id, role, joined_at) VALUES (?, ?, ?, ?)',
      teamId,
      uid,
      uid === req.userId ? 'owner' : 'member',
      now
    );
  }

  // Default #general channel
  const chId = `ch-${uuid().slice(0, 8)}`;
  await db.run(
    `INSERT INTO channels (id, team_id, name, description, type, created_by, created_at)
     VALUES (?, ?, 'general', 'General team discussions and announcements', 'public', ?, ?)`,
    chId,
    teamId,
    req.userId!,
    now
  );

  res.status(201).json({ teamId, defaultChannelId: chId });
});

router.patch('/:id', async (req: AuthenticatedRequest, res) => {
  const teamId = String(req.params.id);
  const { name, description } = req.body as { name?: string; description?: string };
  const existing = await db.get<Record<string, unknown>>('SELECT * FROM teams WHERE id = ?', teamId);
  if (!existing) {
    res.status(404).json({ error: 'Team not found' });
    return;
  }
  await db.run(
    'UPDATE teams SET name = ?, description = ? WHERE id = ?',
    name?.trim() || String(existing.name),
    description !== undefined ? description.trim() : String(existing.description || ''),
    teamId
  );
  res.json({ ok: true });
});

router.post('/:id/members', async (req: AuthenticatedRequest, res) => {
  const teamId = String(req.params.id);
  const { userId, role } = req.body as { userId?: string; role?: string };
  if (!userId) {
    res.status(400).json({ error: 'userId required' });
    return;
  }
  const now = new Date().toISOString();
  await db.run(
    `INSERT INTO team_members (team_id, user_id, role, joined_at) VALUES (?, ?, ?, ?)
     ON CONFLICT (team_id, user_id) DO UPDATE SET role = EXCLUDED.role, joined_at = EXCLUDED.joined_at`,
    teamId,
    userId,
    role || 'member',
    now
  );

  const team = await db.get<{ name: string }>('SELECT name FROM teams WHERE id = ?', teamId);
  const notifId = `n-${uuid().slice(0, 8)}`;
  await db.run(
    `INSERT INTO notifications (id, user_id, type, title, body, link, is_read, metadata, created_at)
     VALUES (?, ?, 'team_invite', ?, ?, '/teams', 0, ?, ?)`,
    notifId,
    userId,
    'Added to team',
    `You were added to ${team?.name || 'a team'}`,
    JSON.stringify({ teamId: req.params.id }),
    now
  );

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

router.delete('/:id/members/:userId', async (req: AuthenticatedRequest, res) => {
  await db.run('DELETE FROM team_members WHERE team_id = ? AND user_id = ?', String(req.params.id), String(req.params.userId));
  res.json({ ok: true });
});

router.post('/:id/channels', async (req: AuthenticatedRequest, res) => {
  const teamId = String(req.params.id);
  const { name, description, type } = req.body as { name?: string; description?: string; type?: 'public' | 'private' };
  if (!name?.trim()) {
    res.status(400).json({ error: 'Channel name required' });
    return;
  }
  const chId = `ch-${uuid().slice(0, 8)}`;
  const now = new Date().toISOString();
  const slug = name.trim().toLowerCase().replace(/\s+/g, '-');
  await db.run(
    `INSERT INTO channels (id, team_id, name, description, type, created_by, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    chId,
    teamId,
    slug,
    description?.trim() || '',
    type || 'public',
    req.userId!,
    now
  );

  res.status(201).json({ channel: { id: chId, team_id: teamId, name: slug, description: description || '', type: type || 'public', created_at: now } });
});

router.get('/channels/:channelId/messages', async (req: AuthenticatedRequest, res) => {
  const rows = await db.all<Record<string, unknown>>(
    'SELECT * FROM messages WHERE channel_id = ? AND thread_parent_id IS NULL ORDER BY created_at ASC',
    String(req.params.channelId)
  );

  res.json({ messages: await Promise.all(rows.map(hydrateChannelMessage)) });
});

router.post('/channels/:channelId/messages', async (req: AuthenticatedRequest, res) => {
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

  await db.run(
    `INSERT INTO messages (id, channel_id, thread_parent_id, sender_id, content, type, attachments, read_by, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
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

  const row = (await db.get<Record<string, unknown>>('SELECT * FROM messages WHERE id = ?', id))!;
  const hydrated = await hydrateChannelMessage(row);
  const io = req.app.get('io');
  if (io) {
    io.to(`chan:${channelId}`).emit('channel:message', hydrated);
  }
  res.status(201).json({ message: hydrated });
});

router.get('/channels/:channelId/threads/:parentId', async (req: AuthenticatedRequest, res) => {
  const parentId = String(req.params.parentId);
  const parent = await db.get<Record<string, unknown>>('SELECT * FROM messages WHERE id = ?', parentId);
  const replies = await db.all<Record<string, unknown>>(
    'SELECT * FROM messages WHERE thread_parent_id = ? ORDER BY created_at ASC',
    parentId
  );

  res.json({
    parent: parent ? await hydrateChannelMessage(parent) : null,
    replies: await Promise.all(replies.map(hydrateChannelMessage)),
  });
});

export default router;
