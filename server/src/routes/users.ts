import { Router } from 'express';
import { v4 as uuid } from 'uuid';
import { db } from '../db/database.js';
import { requireAuth, sanitizeUser, type AuthenticatedRequest } from '../utils/auth.js';

const router = Router();
router.use(requireAuth);

router.get('/search', async (req: AuthenticatedRequest, res) => {
  const q = String(req.query.q || '').trim().toLowerCase();
  const rows = await db.all(
    `SELECT id, name, email, avatar_color, avatar_url, title, department, status, custom_status
     FROM users
     WHERE id != ? AND (LOWER(name) LIKE ? OR LOWER(email) LIKE ? OR LOWER(department) LIKE ?)
     ORDER BY name ASC LIMIT 30`,
    req.userId!,
    `%${q}%`,
    `%${q}%`,
    `%${q}%`
  );
  res.json({ users: rows });
});

router.get('/all', async (_req: AuthenticatedRequest, res) => {
  const rows = await db.all(
    'SELECT id, name, email, avatar_color, avatar_url, title, department, status, custom_status, public_key FROM users ORDER BY name ASC'
  );
  res.json({ users: rows });
});

router.post('/public-key', async (req: AuthenticatedRequest, res) => {
  const { publicKey } = req.body as { publicKey?: string };
  if (!publicKey) {
    res.status(400).json({ error: 'publicKey required' });
    return;
  }
  await db.run('UPDATE users SET public_key = ? WHERE id = ?', publicKey, req.userId!);
  res.json({ ok: true });
});

router.patch('/status', async (req: AuthenticatedRequest, res) => {
  const { status, custom_status } = req.body as { status?: string; custom_status?: string };
  const valid = ['online', 'away', 'busy', 'offline'];
  if (status && !valid.includes(status)) {
    res.status(400).json({ error: 'Invalid status' });
    return;
  }
  const existing = (await db.get<{ status: string; custom_status: string }>(
    'SELECT status, custom_status FROM users WHERE id = ?',
    req.userId!
  ))!;
  const nextStatus = status || existing.status;
  const nextCustom = custom_status !== undefined ? custom_status : existing.custom_status;

  await db.run('UPDATE users SET status = ?, custom_status = ? WHERE id = ?', nextStatus, nextCustom, req.userId!);
  const io = req.app.get('io');
  if (io) {
    io.emit('user:presence', { userId: req.userId, status: nextStatus, custom_status: nextCustom });
  }
  res.json({ status: nextStatus, custom_status: nextCustom });
});

router.patch('/preferences', async (req: AuthenticatedRequest, res) => {
  const { notification_prefs, privacy_prefs, theme } = req.body as {
    notification_prefs?: Record<string, unknown>;
    privacy_prefs?: Record<string, unknown>;
    theme?: string;
  };
  const user = (await db.get<Record<string, unknown>>('SELECT * FROM users WHERE id = ?', req.userId!))!;
  const curNotif = JSON.parse(String(user.notification_prefs || '{}'));
  const curPriv = JSON.parse(String(user.privacy_prefs || '{}'));

  await db.run(
    'UPDATE users SET notification_prefs = ?, privacy_prefs = ?, theme = ? WHERE id = ?',
    JSON.stringify(notification_prefs ? { ...curNotif, ...notification_prefs } : curNotif),
    JSON.stringify(privacy_prefs ? { ...curPriv, ...privacy_prefs } : curPriv),
    theme === 'dark' || theme === 'light' ? theme : String(user.theme),
    req.userId!
  );

  const updated = await db.get<Record<string, unknown>>('SELECT * FROM users WHERE id = ?', req.userId!);
  res.json({ user: sanitizeUser(updated) });
});

router.get('/contacts', async (req: AuthenticatedRequest, res) => {
  const contacts = await db.all(
    `SELECT c.id as contact_record_id, c.group_name, c.status as request_status, c.requester_id,
            u.id, u.name, u.email, u.avatar_color, u.avatar_url, u.title, u.department, u.status, u.custom_status
     FROM contacts c
     JOIN users u ON u.id = c.contact_id
     WHERE c.user_id = ?
     ORDER BY u.name ASC`,
    req.userId!
  );

  const pendingIncoming = await db.all(
    `SELECT c.id as contact_record_id, c.group_name, c.status as request_status, c.requester_id, c.created_at,
            u.id, u.name, u.email, u.avatar_color, u.avatar_url, u.title, u.department, u.status, u.custom_status
     FROM contacts c
     JOIN users u ON u.id = c.user_id
     WHERE c.contact_id = ? AND c.status = 'pending'
     ORDER BY c.created_at DESC`,
    req.userId!
  );

  const blocked = await db.all(
    `SELECT b.id, b.blocked_id, b.created_at, u.name, u.email, u.avatar_color
     FROM blocked_users b
     JOIN users u ON u.id = b.blocked_id
     WHERE b.user_id = ?`,
    req.userId!
  );

  res.json({ contacts, pendingIncoming, blocked });
});

router.post('/contacts/request', async (req: AuthenticatedRequest, res) => {
  const { contactId, groupName } = req.body as { contactId?: string; groupName?: string };
  if (!contactId || contactId === req.userId) {
    res.status(400).json({ error: 'Valid contactId is required' });
    return;
  }
  const existing = await db.get<{ id: string; status: string }>(
    'SELECT id, status FROM contacts WHERE user_id = ? AND contact_id = ?',
    req.userId!,
    contactId
  );

  if (existing) {
    res.status(409).json({ error: `Contact already ${existing.status}` });
    return;
  }

  const now = new Date().toISOString();
  const id = `c-${uuid().slice(0, 8)}`;
  await db.run(
    `INSERT INTO contacts (id, user_id, contact_id, group_name, status, requester_id, created_at)
     VALUES (?, ?, ?, ?, 'pending', ?, ?)`,
    id,
    req.userId!,
    contactId,
    groupName || 'General',
    req.userId!,
    now
  );

  const me = (await db.get<{ name: string }>('SELECT name FROM users WHERE id = ?', req.userId!))!;
  const notifId = `n-${uuid().slice(0, 8)}`;
  await db.run(
    `INSERT INTO notifications (id, user_id, type, title, body, link, is_read, metadata, created_at)
     VALUES (?, ?, 'contact_request', ?, ?, '/contacts', 0, ?, ?)`,
    notifId,
    contactId,
    'New contact invitation',
    `${me.name} sent you a contact request`,
    JSON.stringify({ fromUserId: req.userId }),
    now
  );

  const io = req.app.get('io');
  if (io) {
    io.to(`user:${contactId}`).emit('notification:new', {
      id: notifId,
      type: 'contact_request',
      title: 'New contact invitation',
      body: `${me.name} sent you a contact request`,
      created_at: now,
    });
  }

  res.status(201).json({ id, status: 'pending' });
});

router.post('/contacts/:id/respond', async (req: AuthenticatedRequest, res) => {
  const { action } = req.body as { action?: 'accept' | 'reject' };
  const row = await db.get<Record<string, string>>(
    'SELECT * FROM contacts WHERE id = ? AND contact_id = ?',
    String(req.params.id),
    req.userId!
  );

  if (!row) {
    res.status(404).json({ error: 'Contact request not found' });
    return;
  }

  if (action === 'accept') {
    await db.run("UPDATE contacts SET status = 'accepted' WHERE id = ?", row.id);
    await db.run(
      `INSERT OR IGNORE INTO contacts (id, user_id, contact_id, group_name, status, requester_id, created_at)
       VALUES (?, ?, ?, 'General', 'accepted', ?, ?)`,
      `c-${uuid().slice(0, 8)}`,
      req.userId!,
      row.user_id,
      row.requester_id,
      new Date().toISOString()
    );
    res.json({ status: 'accepted' });
  } else {
    await db.run("UPDATE contacts SET status = 'rejected' WHERE id = ?", row.id);
    res.json({ status: 'rejected' });
  }
});

router.patch('/contacts/:contactId/group', async (req: AuthenticatedRequest, res) => {
  const { groupName } = req.body as { groupName?: string };
  await db.run(
    'UPDATE contacts SET group_name = ? WHERE user_id = ? AND contact_id = ?',
    groupName?.trim() || 'General',
    req.userId!,
    String(req.params.contactId)
  );
  res.json({ ok: true });
});

router.post('/block', async (req: AuthenticatedRequest, res) => {
  const { blockedId } = req.body as { blockedId?: string };
  if (!blockedId || blockedId === req.userId) {
    res.status(400).json({ error: 'Valid blockedId required' });
    return;
  }
  await db.run(
    'INSERT OR IGNORE INTO blocked_users (id, user_id, blocked_id, created_at) VALUES (?, ?, ?, ?)',
    `b-${uuid().slice(0, 8)}`,
    req.userId!,
    blockedId,
    new Date().toISOString()
  );
  res.json({ ok: true });
});

router.delete('/unblock/:blockedId', async (req: AuthenticatedRequest, res) => {
  await db.run('DELETE FROM blocked_users WHERE user_id = ? AND blocked_id = ?', req.userId!, String(req.params.blockedId));
  res.json({ ok: true });
});

export default router;
