import { Router } from 'express';
import { v4 as uuid } from 'uuid';
import { db } from '../db/database.js';
import {
  hashPassword,
  verifyPassword,
  signToken,
  hashToken,
  requireAuth,
  sanitizeUser,
  type AuthenticatedRequest,
} from '../utils/auth.js';
import { sendResetCodeEmail } from '../utils/mailer.js';

const router = Router();
const COLORS = ['#4F46E5', '#06B6D4', '#10B981', '#8B5CF6', '#F59E0B', '#EC4899', '#3B82F6'];

function createSessionForUser(userId: string, req: AuthenticatedRequest) {
  const sessionId = uuid();
  const exp = Date.now() + 7 * 24 * 60 * 60 * 1000;
  const token = signToken({ userId, sessionId, exp });
  const now = new Date().toISOString();
  const ua = req.headers['user-agent'] || 'Web Browser';
  const ip = req.ip || '127.0.0.1';

  db.prepare(`
    INSERT INTO sessions (id, user_id, token_hash, device_info, ip_address, created_at, expires_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(sessionId, userId, hashToken(token), ua.slice(0, 120), ip, now, new Date(exp).toISOString());

  return { token, sessionId };
}

router.post('/register', (req: AuthenticatedRequest, res) => {
  const { name, email, password, title, department } = req.body as {
    name?: string;
    email?: string;
    password?: string;
    title?: string;
    department?: string;
  };

  if (!name?.trim() || !email?.trim() || !password || password.length < 6) {
    res.status(400).json({ error: 'Name, valid email, and password (6+ chars) are required' });
    return;
  }

  const normalizedEmail = email.trim().toLowerCase();
  const exists = db.prepare('SELECT id FROM users WHERE email = ?').get(normalizedEmail);
  if (exists) {
    res.status(409).json({ error: 'An account with this email already exists' });
    return;
  }

  const id = `u-${uuid().slice(0, 8)}`;
  const color = COLORS[Math.floor(Math.random() * COLORS.length)];
  const now = new Date().toISOString();

  db.prepare(`
    INSERT INTO users (id, name, email, password_hash, avatar_color, title, department, status, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, 'online', ?)
  `).run(
    id,
    name.trim(),
    normalizedEmail,
    hashPassword(password),
    color,
    title?.trim() || 'Team Member',
    department?.trim() || 'General',
    now
  );

  // Auto-add to public teams so new users have immediate collaboration context
  const publicTeams = db.prepare('SELECT id FROM teams WHERE is_public = 1').all() as Array<{ id: string }>;
  const addTeamMember = db.prepare('INSERT OR IGNORE INTO team_members (team_id, user_id, role, joined_at) VALUES (?, ?, ?, ?)');
  for (const t of publicTeams) {
    addTeamMember.run(t.id, id, 'member', now);
  }

  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(id) as Record<string, unknown>;
  const { token, sessionId } = createSessionForUser(id, req);

  res.status(201).json({ token, sessionId, user: sanitizeUser(user) });
});

router.post('/login', (req: AuthenticatedRequest, res) => {
  const { email, password } = req.body as { email?: string; password?: string };
  if (!email || !password) {
    res.status(400).json({ error: 'Email and password are required' });
    return;
  }

  const user = db
    .prepare('SELECT * FROM users WHERE email = ?')
    .get(email.trim().toLowerCase()) as Record<string, unknown> | undefined;

  if (!user || !verifyPassword(password, String(user.password_hash))) {
    res.status(401).json({ error: 'Invalid email or password' });
    return;
  }

  db.prepare("UPDATE users SET status = CASE WHEN status = 'offline' THEN 'online' ELSE status END WHERE id = ?").run(
    String(user.id)
  );
  const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(String(user.id)) as Record<string, unknown>;
  const { token, sessionId } = createSessionForUser(String(user.id), req);

  res.json({ token, sessionId, user: sanitizeUser(updated) });
});

router.post('/demo', (req: AuthenticatedRequest, res) => {
  const user = db.prepare("SELECT * FROM users WHERE email = 'alex@connectors.io'").get() as
    | Record<string, unknown>
    | undefined;
  if (!user) {
    res.status(404).json({ error: 'Demo user not found' });
    return;
  }
  const { token, sessionId } = createSessionForUser(String(user.id), req);
  res.json({ token, sessionId, user: sanitizeUser(user) });
});

router.post('/google', async (req: AuthenticatedRequest, res) => {
  const { email, name, idToken } = req.body as { email?: string; name?: string; idToken?: string };

  let verifiedEmail = email?.trim().toLowerCase();
  let verifiedName = name?.trim();

  if (idToken) {
    try {
      const gRes = await fetch(`https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(idToken)}`);
      if (!gRes.ok) {
        res.status(401).json({ error: 'Invalid Google token' });
        return;
      }
      const info = (await gRes.json()) as { email?: string; name?: string };
      verifiedEmail = info.email?.toLowerCase();
      verifiedName = info.name || verifiedName;
    } catch {
      res.status(502).json({ error: 'Failed to verify Google token' });
      return;
    }
  }

  if (!verifiedEmail) {
    res.status(400).json({ error: 'Google email is required' });
    return;
  }

  const normalizedEmail = verifiedEmail;
  let user = db.prepare('SELECT * FROM users WHERE email = ?').get(normalizedEmail) as Record<string, unknown> | undefined;
  const now = new Date().toISOString();

  if (!user) {
    const id = `u-${uuid().slice(0, 8)}`;
    const color = COLORS[Math.floor(Math.random() * COLORS.length)];
    const displayName = verifiedName || normalizedEmail.split('@')[0];

    db.prepare(`
      INSERT INTO users (id, name, email, password_hash, avatar_color, title, department, status, auth_provider, created_at)
      VALUES (?, ?, ?, ?, ?, 'Google User', 'Workspace', 'online', 'google', ?)
    `).run(id, displayName, normalizedEmail, hashPassword(uuid()), color, now);

    const publicTeams = db.prepare('SELECT id FROM teams WHERE is_public = 1').all() as Array<{ id: string }>;
    const addTeamMember = db.prepare('INSERT OR IGNORE INTO team_members (team_id, user_id, role, joined_at) VALUES (?, ?, ?, ?)');
    for (const t of publicTeams) {
      addTeamMember.run(t.id, id, 'member', now);
    }

    user = db.prepare('SELECT * FROM users WHERE id = ?').get(id) as Record<string, unknown>;
  } else {
    db.prepare("UPDATE users SET status = CASE WHEN status = 'offline' THEN 'online' ELSE status END WHERE id = ?").run(
      String(user.id)
    );
    user = db.prepare('SELECT * FROM users WHERE id = ?').get(String(user.id)) as Record<string, unknown>;
  }

  const { token, sessionId } = createSessionForUser(String(user.id), req);
  res.json({ token, sessionId, user: sanitizeUser(user) });
});

router.post('/logout', requireAuth, (req: AuthenticatedRequest, res) => {
  if (req.sessionId) {
    db.prepare('DELETE FROM sessions WHERE id = ?').run(req.sessionId);
  }
  res.json({ ok: true });
});

router.get('/me', requireAuth, (req: AuthenticatedRequest, res) => {
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(req.userId!) as Record<string, unknown> | undefined;
  if (!user) {
    res.status(404).json({ error: 'User not found' });
    return;
  }
  res.json({ user: sanitizeUser(user), sessionId: req.sessionId });
});

router.get('/sessions', requireAuth, (req: AuthenticatedRequest, res) => {
  const rows = db
    .prepare('SELECT id, device_info, ip_address, created_at, expires_at FROM sessions WHERE user_id = ? ORDER BY created_at DESC')
    .all(req.userId!) as Array<Record<string, unknown>>;
  res.json({
    sessions: rows.map((s) => ({ ...s, current: s.id === req.sessionId })),
  });
});

router.delete('/sessions/:id', requireAuth, (req: AuthenticatedRequest, res) => {
  db.prepare('DELETE FROM sessions WHERE id = ? AND user_id = ?').run(String(req.params.id), req.userId!);
  res.json({ ok: true });
});

router.patch('/profile', requireAuth, (req: AuthenticatedRequest, res) => {
  const { name, email, title, department, avatar_color, avatar_url, theme } = req.body as Record<string, string | undefined>;
  const existing = db.prepare('SELECT * FROM users WHERE id = ?').get(req.userId!) as Record<string, unknown>;
  if (!existing) {
    res.status(404).json({ error: 'User not found' });
    return;
  }

  let nextEmail = String(existing.email);
  if (email !== undefined && email.trim()) {
    const normalized = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized)) {
      res.status(400).json({ error: 'Please enter a valid email address' });
      return;
    }
    if (normalized !== nextEmail) {
      const taken = db.prepare('SELECT id FROM users WHERE email = ? AND id != ?').get(normalized, req.userId!);
      if (taken) {
        res.status(409).json({ error: 'This email is already in use by another account' });
        return;
      }
      nextEmail = normalized;
    }
  }

  db.prepare(`
    UPDATE users SET name = ?, email = ?, title = ?, department = ?, avatar_color = ?, avatar_url = ?, theme = ? WHERE id = ?
  `).run(
    name?.trim() || String(existing.name),
    nextEmail,
    title?.trim() ?? String(existing.title),
    department?.trim() ?? String(existing.department),
    avatar_color || String(existing.avatar_color),
    avatar_url !== undefined ? avatar_url : String(existing.avatar_url || ''),
    theme === 'dark' || theme === 'light' ? theme : String(existing.theme),
    req.userId!
  );

  const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(req.userId!) as Record<string, unknown>;
  const io = req.app.get('io');
  if (io) {
    io.emit('users:updated', { userId: req.userId! });
  }
  res.json({ user: sanitizeUser(updated) });
});

router.delete('/account', requireAuth, (req: AuthenticatedRequest, res) => {
  const userId = req.userId!;
  db.prepare('DELETE FROM sessions WHERE user_id = ?').run(userId);
  db.prepare('DELETE FROM notifications WHERE user_id = ?').run(userId);
  db.prepare('DELETE FROM contacts WHERE user_id = ? OR contact_id = ?').run(userId, userId);
  db.prepare('DELETE FROM blocked_users WHERE user_id = ? OR blocked_id = ?').run(userId, userId);
  db.prepare('DELETE FROM conversation_members WHERE user_id = ?').run(userId);
  db.prepare('DELETE FROM team_members WHERE user_id = ?').run(userId);
  db.prepare('DELETE FROM users WHERE id = ?').run(userId);

  const io = req.app.get('io');
  if (io) {
    io.emit('users:updated', { userId });
  }
  res.json({ ok: true });
});

router.patch('/password', requireAuth, (req: AuthenticatedRequest, res) => {
  const { currentPassword, newPassword } = req.body as { currentPassword?: string; newPassword?: string };
  if (!currentPassword || !newPassword || newPassword.length < 6) {
    res.status(400).json({ error: 'Current password and new password (6+ chars) are required' });
    return;
  }
  const user = db.prepare('SELECT password_hash FROM users WHERE id = ?').get(req.userId!) as { password_hash: string };
  if (!verifyPassword(currentPassword, user.password_hash)) {
    res.status(400).json({ error: 'Current password is incorrect' });
    return;
  }
  db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hashPassword(newPassword), req.userId!);
  res.json({ ok: true });
});

const resetCodes = new Map<string, { code: string; expiresAt: number }>();

router.post('/forgot-password', async (req, res) => {
  const { email } = req.body as { email?: string };
  const normalizedEmail = (email || '').trim().toLowerCase();
  if (!normalizedEmail) {
    res.status(400).json({ error: 'Please enter your work email' });
    return;
  }
  const user = db.prepare('SELECT id FROM users WHERE email = ?').get(normalizedEmail);
  if (!user) {
    res.status(404).json({ error: 'No account found with this email' });
    return;
  }
  const code = String(Math.floor(100000 + Math.random() * 900000));
  resetCodes.set(normalizedEmail, { code, expiresAt: Date.now() + 10 * 60 * 1000 });

  const mailResult = await sendResetCodeEmail(normalizedEmail, code);
  if (!mailResult.sent) {
    res.status(503).json({
      error: 'Email delivery is not configured on the server yet. Set SMTP_USER & SMTP_PASS (or RESEND_API_KEY) on Render to send reset codes.',
    });
    return;
  }

  res.json({
    ok: true,
    message: `We sent a 6-digit verification code to ${normalizedEmail}. Please check your inbox.`,
  });
});

router.post('/reset-password', (req, res) => {
  const { email, code, newPassword } = req.body as { email?: string; code?: string; newPassword?: string };
  const normalizedEmail = (email || '').trim().toLowerCase();
  if (!normalizedEmail || !code?.trim() || !newPassword || newPassword.length < 6) {
    res.status(400).json({ error: 'Email, 6-digit code, and new password (6+ chars) are required' });
    return;
  }
  const entry = resetCodes.get(normalizedEmail);
  if (!entry || entry.code !== code.trim() || Date.now() > entry.expiresAt) {
    res.status(400).json({ error: 'Invalid or expired reset code' });
    return;
  }
  db.prepare('UPDATE users SET password_hash = ? WHERE email = ?').run(hashPassword(newPassword), normalizedEmail);
  resetCodes.delete(normalizedEmail);
  res.json({ ok: true });
});

export default router;
