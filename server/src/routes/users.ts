import { Router } from 'express';
import { v4 as uuid } from 'uuid';
import { db } from '../db/database.js';
import { requireAuth, sanitizeUser, type AuthenticatedRequest } from '../utils/auth.js';

const router = Router();
router.use(requireAuth);

router.get('/search', (req: AuthenticatedRequest, res) => {
  const q = String(req.query.q || '').trim().toLowerCase();
  const rows = db
    .prepare(
      `SELECT id, name, email, avatar_color, avatar_url, title, department, status, custom_status
       FROM users
       WHERE id != ? AND (LOWER(name) LIKE ? OR LOWER(email) LIKE ? OR LOWER(department) LIKE ?)
       ORDER BY name ASC LIMIT 30`
    )
    .all(req.userId!, `%${q}%`, `%${q}%`, `%${q}%`);
  res.json({ users: rows });
});

router.get('/all', (req: AuthenticatedRequest, res) => {
  const rows = db
    .prepare('SELECT id, name, email, avatar_color, avatar_url, title, department, status, custom_status, public_key FROM users ORDER BY name ASC')
    .all();
  res.json({ users: rows });
});

router.post('/public-key', (req: AuthenticatedRequest, res) => {
  const { publicKey } = req.body as { publicKey?: string };
  if (!publicKey) {
    res.status(400).json({ error: 'publicKey required' });
    return;
  }
  db.prepare('UPDATE users SET public_key = ? WHERE id = ?').run(publicKey, req.userId!);
  res.json({ ok: true });
});

router.patch('/status', (req: AuthenticatedRequest, res) => {
  const { status, custom_status } = req.body as { status?: string; custom_status?: string };
  const valid = ['online', 'away', 'busy', 'offline'];
  if (status && !valid.includes(status)) {
    res.status(400).json({ error: 'Invalid status' });
    return;
  }
  const existing = db.prepare('SELECT status, custom_status FROM users WHERE id = ?').get(req.userId!) as {
    status: string;
    custom_status: string;
  };
  const nextStatus = status || existing.status;
  const nextCustom = custom_status !== undefined ? custom_status : existing.custom_status;

  db.prepare('UPDATE users SET status = ?, custom_status = ? WHERE id = ?').run(nextStatus, nextCustom, req.userId!);
  const io = req.app.get('io');
  if (io) {
    io.emit('user:presence', { userId: req.userId, status: nextStatus, custom_status: nextCustom });
  }
  res.json({ status: nextStatus, custom_status: nextCustom });
});

router.patch('/preferences', (req: AuthenticatedRequest, res) => {
  const { notification_prefs, privacy_prefs, theme } = req.body as {
    notification_prefs?: Record<string, unknown>;
    privacy_prefs?: Record<string, unknown>;
    theme?: string;
  };
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(req.userId!) as Record<string, unknown>;
  const curNotif = JSON.parse(String(user.notification_prefs || '{}'));
  const curPriv = JSON.parse(String(user.privacy_prefs || '{}'));

  db.prepare('UPDATE users SET notification_prefs = ?, privacy_prefs = ?, theme = ? WHERE id = ?').run(
    JSON.stringify(notification_prefs ? { ...curNotif, ...notification_prefs } : curNotif),
    JSON.stringify(privacy_prefs ? { ...curPriv, ...privacy_prefs } : curPriv),
    theme === 'dark' || theme === 'light' ? theme : String(user.theme),
    req.userId!
  );

  const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(req.userId!) as Record<string, unknown>;
  res.json({ user: sanitizeUser(updated) });
});

router.get('/contacts', (req: AuthenticatedRequest, res) => {
  const contacts = db
    .prepare(
      `SELECT c.id as contact_record_id, c.group_name, c.status as request_status, c.requester_id,
              u.id, u.name, u.email, u.avatar_color, u.title, u.department, u.status, u.custom_status
       FROM contacts c
       JOIN users u ON u.id = c.contact_id
       WHERE c.user_id = ?
       ORDER BY u.name ASC`
    )
    .all(req.userId!);

  const pendingIncoming = db
    .prepare(
      `SELECT c.id as contact_record_id, c.group_name, c.status as request_status, c.requester_id, c.created_at,
              u.id, u.name, u.email, u.avatar_color, u.title, u.department, u.status, u.custom_status
       FROM contacts c
       JOIN users u ON u.id = c.user_id
       WHERE c.contact_id = ? AND c.status = 'pending'
       ORDER BY c.created_at DESC`
    )
    .all(req.userId!);

  const blocked = db
    .prepare(
      `SELECT b.id, b.blocked_id, b.created_at, u.name, u.email, u.avatar_color
       FROM blocked_users b
       JOIN users u ON u.id = b.blocked_id
       WHERE b.user_id = ?`
    )
    .all(req.userId!);

  res.json({ contacts, pendingIncoming, blocked });
});

router.post('/contacts/request', (req: AuthenticatedRequest, res) => {
  const { contactId, groupName } = req.body as { contactId?: string; groupName?: string };
  if (!contactId || contactId === req.userId) {
    res.status(400).json({ error: 'Valid contactId is required' });
    return;
  }
  const existing = db
    .prepare('SELECT id, status FROM contacts WHERE user_id = ? AND contact_id = ?')
    .get(req.userId!, contactId) as { id: string; status: string } | undefined;

  if (existing) {
    res.status(409).json({ error: `Contact already ${existing.status}` });
    return;
  }

  const now = new Date().toISOString();
  const id = `c-${uuid().slice(0, 8)}`;
  db.prepare(`
    INSERT INTO contacts (id, user_id, contact_id, group_name, status, requester_id, created_at)
    VALUES (?, ?, ?, ?, 'pending', ?, ?)
  `).run(id, req.userId!, contactId, groupName || 'General', req.userId!, now);

  const me = db.prepare('SELECT name FROM users WHERE id = ?').get(req.userId!) as { name: string };
  const notifId = `n-${uuid().slice(0, 8)}`;
  db.prepare(`
    INSERT INTO notifications (id, user_id, type, title, body, link, is_read, metadata, created_at)
    VALUES (?, ?, 'contact_request', ?, ?, '/contacts', 0, ?, ?)
  `).run(notifId, contactId, 'New contact invitation', `${me.name} sent you a contact request`, JSON.stringify({ fromUserId: req.userId }), now);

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

router.post('/contacts/:id/respond', (req: AuthenticatedRequest, res) => {
  const { action } = req.body as { action?: 'accept' | 'reject' };
  const row = db
    .prepare('SELECT * FROM contacts WHERE id = ? AND contact_id = ?')
    .get(String(req.params.id), req.userId!) as Record<string, string> | undefined;

  if (!row) {
    res.status(404).json({ error: 'Contact request not found' });
    return;
  }

  if (action === 'accept') {
    db.prepare("UPDATE contacts SET status = 'accepted' WHERE id = ?").run(row.id);
    db.prepare(`
      INSERT OR IGNORE INTO contacts (id, user_id, contact_id, group_name, status, requester_id, created_at)
      VALUES (?, ?, ?, 'General', 'accepted', ?, ?)
    `).run(`c-${uuid().slice(0, 8)}`, req.userId!, row.user_id, row.requester_id, new Date().toISOString());
    res.json({ status: 'accepted' });
  } else {
    db.prepare("UPDATE contacts SET status = 'rejected' WHERE id = ?").run(row.id);
    res.json({ status: 'rejected' });
  }
});

router.patch('/contacts/:contactId/group', (req: AuthenticatedRequest, res) => {
  const { groupName } = req.body as { groupName?: string };
  db.prepare('UPDATE contacts SET group_name = ? WHERE user_id = ? AND contact_id = ?').run(
    groupName?.trim() || 'General',
    req.userId!,
    String(req.params.contactId)
  );
  res.json({ ok: true });
});

router.post('/block', (req: AuthenticatedRequest, res) => {
  const { blockedId } = req.body as { blockedId?: string };
  if (!blockedId || blockedId === req.userId) {
    res.status(400).json({ error: 'Valid blockedId required' });
    return;
  }
  db.prepare('INSERT OR IGNORE INTO blocked_users (id, user_id, blocked_id, created_at) VALUES (?, ?, ?, ?)').run(
    `b-${uuid().slice(0, 8)}`,
    req.userId!,
    blockedId,
    new Date().toISOString()
  );
  res.json({ ok: true });
});

router.delete('/unblock/:blockedId', (req: AuthenticatedRequest, res) => {
  db.prepare('DELETE FROM blocked_users WHERE user_id = ? AND blocked_id = ?').run(req.userId!, String(req.params.blockedId));
  res.json({ ok: true });
});

export default router;
