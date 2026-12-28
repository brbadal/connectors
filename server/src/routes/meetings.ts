import { Router } from 'express';
import { v4 as uuid } from 'uuid';
import { db } from '../db/database.js';
import { requireAuth, type AuthenticatedRequest } from '../utils/auth.js';

const router = Router();
router.use(requireAuth);

router.get('/', (_req: AuthenticatedRequest, res) => {
  const rows = db.prepare('SELECT * FROM meetings ORDER BY start_time ASC').all() as Array<Record<string, unknown>>;
  const users = db.prepare('SELECT id, name, email, avatar_color, title FROM users').all() as Array<Record<string, unknown>>;
  const userMap = new Map(users.map((u) => [String(u.id), u]));

  const meetings = rows.map((m) => {
    const parts = JSON.parse(String(m.participants || '[]')) as Array<{ userId: string; rsvp: string }>;
    return {
      ...m,
      host: userMap.get(String(m.host_id)) || null,
      participants: parts.map((p) => ({ ...p, user: userMap.get(p.userId) || null })),
    };
  });

  res.json({ meetings });
});

router.post('/', (req: AuthenticatedRequest, res) => {
  const { title, description, startTime, endTime, recurrence, participantIds, instant } = req.body as {
    title?: string;
    description?: string;
    startTime?: string;
    endTime?: string;
    recurrence?: string;
    participantIds?: string[];
    instant?: boolean;
  };

  const id = `mtg-${uuid().slice(0, 8)}`;
  const code = `conn-${uuid().slice(0, 6)}`;
  const now = new Date();
  const start = instant ? now.toISOString() : startTime || now.toISOString();
  const end = instant
    ? new Date(now.getTime() + 60 * 60000).toISOString()
    : endTime || new Date(new Date(start).getTime() + 45 * 60000).toISOString();

  const uniqueParts = Array.from(new Set([req.userId!, ...(participantIds || [])]));
  const participants = uniqueParts.map((uid) => ({
    userId: uid,
    rsvp: uid === req.userId ? 'accepted' : 'pending',
  }));

  db.prepare(`
    INSERT INTO meetings (id, title, description, host_id, meeting_code, start_time, end_time, recurrence, status, participants, notes, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '', ?)
  `).run(
    id,
    title?.trim() || (instant ? 'Instant Connectors Meeting' : 'Team Meeting'),
    description?.trim() || '',
    req.userId!,
    code,
    start,
    end,
    recurrence || 'none',
    instant ? 'active' : 'scheduled',
    JSON.stringify(participants),
    now.toISOString()
  );

  // Notify invited participants
  const host = db.prepare('SELECT name FROM users WHERE id = ?').get(req.userId!) as { name: string };
  const io = req.app.get('io');
  for (const uid of uniqueParts) {
    if (uid === req.userId) continue;
    const notifId = `n-${uuid().slice(0, 8)}`;
    const body = `${host.name} invited you to "${title?.trim() || 'Team Meeting'}"`;
    db.prepare(`
      INSERT INTO notifications (id, user_id, type, title, body, link, is_read, metadata, created_at)
      VALUES (?, ?, 'meeting', 'Meeting invitation', ?, '/meetings', 0, ?, ?)
    `).run(notifId, uid, body, JSON.stringify({ meetingId: id, meetingCode: code }), now.toISOString());

    if (io) {
      io.to(`user:${uid}`).emit('notification:new', {
        id: notifId,
        type: 'meeting',
        title: 'Meeting invitation',
        body,
        created_at: now.toISOString(),
      });
    }
  }

  res.status(201).json({ id, meeting_code: code, status: instant ? 'active' : 'scheduled' });
});

router.patch('/:id', (req: AuthenticatedRequest, res) => {
  const mtgId = String(req.params.id);
  const { status, notes, rsvp } = req.body as { status?: string; notes?: string; rsvp?: string };
  const mtg = db.prepare('SELECT * FROM meetings WHERE id = ?').get(mtgId) as Record<string, unknown> | undefined;
  if (!mtg) {
    res.status(404).json({ error: 'Meeting not found' });
    return;
  }

  let participants = JSON.parse(String(mtg.participants || '[]')) as Array<{ userId: string; rsvp: string }>;
  if (rsvp) {
    const idx = participants.findIndex((p) => p.userId === req.userId);
    if (idx >= 0) participants[idx].rsvp = rsvp;
    else participants.push({ userId: req.userId!, rsvp });
  }

  db.prepare('UPDATE meetings SET status = ?, notes = ?, participants = ? WHERE id = ?').run(
    status || String(mtg.status),
    notes !== undefined ? notes : String(mtg.notes || ''),
    JSON.stringify(participants),
    mtgId
  );

  res.json({ ok: true });
});

router.delete('/:id', (req: AuthenticatedRequest, res) => {
  db.prepare('DELETE FROM meetings WHERE id = ? AND host_id = ?').run(String(req.params.id), req.userId!);
  res.json({ ok: true });
});

export default router;
