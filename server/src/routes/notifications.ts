import { Router } from 'express';
import { db } from '../db/database.js';
import { requireAuth, type AuthenticatedRequest } from '../utils/auth.js';

const router = Router();
router.use(requireAuth);

router.get('/', async (req: AuthenticatedRequest, res) => {
  const rows = await db.all<Record<string, unknown>>(
    'SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 60',
    req.userId!
  );

  res.json({
    notifications: rows.map((n) => ({
      ...n,
      is_read: Boolean(n.is_read),
      metadata: JSON.parse(String(n.metadata || '{}')),
    })),
  });
});

router.post('/:id/read', async (req: AuthenticatedRequest, res) => {
  await db.run('UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?', String(req.params.id), req.userId!);
  res.json({ ok: true });
});

router.post('/read-all', async (req: AuthenticatedRequest, res) => {
  await db.run('UPDATE notifications SET is_read = 1 WHERE user_id = ?', req.userId!);
  res.json({ ok: true });
});

export default router;
