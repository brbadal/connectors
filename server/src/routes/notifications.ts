import { Router } from 'express';
import { db } from '../db/database.js';
import { requireAuth, type AuthenticatedRequest } from '../utils/auth.js';

const router = Router();
router.use(requireAuth);

router.get('/', (req: AuthenticatedRequest, res) => {
  const rows = db
    .prepare('SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 60')
    .all(req.userId!) as Array<Record<string, unknown>>;

  res.json({
    notifications: rows.map((n) => ({
      ...n,
      is_read: Boolean(n.is_read),
      metadata: JSON.parse(String(n.metadata || '{}')),
    })),
  });
});

router.post('/:id/read', (req: AuthenticatedRequest, res) => {
  db.prepare('UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?').run(String(req.params.id), req.userId!);
  res.json({ ok: true });
});

router.post('/read-all', (req: AuthenticatedRequest, res) => {
  db.prepare('UPDATE notifications SET is_read = 1 WHERE user_id = ?').run(req.userId!);
  res.json({ ok: true });
});

export default router;
