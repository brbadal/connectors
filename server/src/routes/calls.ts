import { Router } from 'express';
import { v4 as uuid } from 'uuid';
import { db } from '../db/database.js';
import { getActiveCallsForUser } from '../socket/index.js';
import { requireAuth, type AuthenticatedRequest } from '../utils/auth.js';

const router = Router();
router.use(requireAuth);

router.get('/active', (req: AuthenticatedRequest, res) => {
  res.json({ calls: getActiveCallsForUser(req.userId!) });
});

router.get('/', async (req: AuthenticatedRequest, res) => {
  const rows = await db.all<Record<string, unknown>>('SELECT * FROM calls ORDER BY started_at DESC LIMIT 50');
  const users = await db.all<Record<string, unknown>>('SELECT id, name, avatar_color, title, status FROM users');
  const userMap = new Map(users.map((u) => [String(u.id), u]));

  const filtered = rows
    .map((c) => {
      const partIds = JSON.parse(String(c.participants || '[]')) as string[];
      return {
        ...c,
        caller_id: String(c.caller_id),
        is_group: Boolean(c.is_group),
        caller: userMap.get(String(c.caller_id)) || null,
        participantUsers: partIds.map((pid) => userMap.get(pid)).filter(Boolean),
        participantIds: partIds,
      };
    })
    .filter((c) => c.caller_id === req.userId || c.participantIds.includes(req.userId!));

  res.json({ calls: filtered });
});

router.post('/', async (req: AuthenticatedRequest, res) => {
  const { participants, type, isGroup, status, durationSeconds } = req.body as {
    participants?: string[];
    type?: 'audio' | 'video';
    isGroup?: boolean;
    status?: string;
    durationSeconds?: number;
  };

  const id = `call-${uuid().slice(0, 8)}`;
  const now = new Date().toISOString();
  const partList = Array.from(new Set([req.userId!, ...(participants || [])]));

  await db.run(
    `INSERT INTO calls (id, caller_id, participants, type, is_group, status, started_at, ended_at, duration_seconds)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    id,
    req.userId!,
    JSON.stringify(partList),
    type || 'audio',
    isGroup || partList.length > 2 ? 1 : 0,
    status || 'ended',
    now,
    now,
    durationSeconds || 0
  );

  res.status(201).json({ id });
});

export default router;
