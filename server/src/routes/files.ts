import { Router } from 'express';
import multer from 'multer';
import path from 'node:path';
import fs from 'node:fs';
import { v4 as uuid } from 'uuid';
import { db, uploadRoot } from '../db/database.js';
import { requireAuth, type AuthenticatedRequest } from '../utils/auth.js';

const router = Router();

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, uploadRoot),
  filename: (_req, file, cb) => {
    const safeName = `${Date.now()}-${uuid().slice(0, 6)}-${file.originalname.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
    cb(null, safeName);
  },
});

const upload = multer({ storage, limits: { fileSize: 50 * 1024 * 1024 } });

router.use(requireAuth);

router.get('/', (req: AuthenticatedRequest, res) => {
  const q = String(req.query.q || '').trim().toLowerCase();
  const rows = db
    .prepare(
      `SELECT f.*, u.name as uploader_name, u.avatar_color as uploader_color
       FROM files f
       JOIN users u ON u.id = f.uploaded_by
       WHERE LOWER(f.original_name) LIKE ?
       ORDER BY f.created_at DESC`
    )
    .all(`%${q}%`) as Array<Record<string, unknown>>;

  const visible = rows.filter((f) => {
    if (f.uploaded_by === req.userId) return true;
    if (f.permissions === 'public' || f.permissions === 'team') return true;
    const shared = JSON.parse(String(f.shared_with || '[]')) as string[];
    return shared.includes(req.userId!);
  });

  res.json({
    files: visible.map((f) => ({
      ...f,
      shared_with: JSON.parse(String(f.shared_with || '[]')),
    })),
  });
});

router.post('/upload', upload.single('file'), (req: AuthenticatedRequest, res) => {
  if (!req.file) {
    res.status(400).json({ error: 'No file uploaded' });
    return;
  }

  const { conversationId, channelId, permissions } = req.body as {
    conversationId?: string;
    channelId?: string;
    permissions?: string;
  };

  const id = `f-${uuid().slice(0, 8)}`;
  const now = new Date().toISOString();

  db.prepare(`
    INSERT INTO files (id, name, original_name, mime_type, size, path, uploaded_by, conversation_id, channel_id, permissions, shared_with, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '[]', ?)
  `).run(
    id,
    req.file.filename,
    req.file.originalname,
    req.file.mimetype,
    req.file.size,
    req.file.path,
    req.userId!,
    conversationId || null,
    channelId || null,
    permissions || 'team',
    now
  );

  const fileRecord = db
    .prepare(
      `SELECT f.*, u.name as uploader_name, u.avatar_color as uploader_color
       FROM files f JOIN users u ON u.id = f.uploaded_by WHERE f.id = ?`
    )
    .get(id) as Record<string, unknown>;

  res.status(201).json({
    file: {
      ...fileRecord,
      shared_with: [],
      url: `/api/files/${id}/preview`,
      downloadUrl: `/api/files/${id}/download`,
    },
  });
});

router.get('/:id/preview', (req: AuthenticatedRequest, res) => {
  const file = db.prepare('SELECT * FROM files WHERE id = ?').get(String(req.params.id)) as Record<string, unknown> | undefined;
  if (!file || !fs.existsSync(String(file.path))) {
    res.status(404).json({ error: 'File not found' });
    return;
  }
  res.setHeader('Content-Type', String(file.mime_type));
  res.sendFile(path.resolve(String(file.path)));
});

router.get('/:id/download', (req: AuthenticatedRequest, res) => {
  const file = db.prepare('SELECT * FROM files WHERE id = ?').get(String(req.params.id)) as Record<string, unknown> | undefined;
  if (!file || !fs.existsSync(String(file.path))) {
    res.status(404).json({ error: 'File not found' });
    return;
  }
  res.download(path.resolve(String(file.path)), String(file.original_name));
});

router.patch('/:id/permissions', (req: AuthenticatedRequest, res) => {
  const fileId = String(req.params.id);
  const { permissions, sharedWith } = req.body as { permissions?: string; sharedWith?: string[] };
  const file = db.prepare('SELECT * FROM files WHERE id = ?').get(fileId) as Record<string, unknown> | undefined;
  if (!file || file.uploaded_by !== req.userId) {
    res.status(403).json({ error: 'Only the file owner can change permissions' });
    return;
  }
  db.prepare('UPDATE files SET permissions = ?, shared_with = ? WHERE id = ?').run(
    permissions || String(file.permissions),
    JSON.stringify(sharedWith || JSON.parse(String(file.shared_with || '[]'))),
    fileId
  );
  res.json({ ok: true });
});

router.delete('/:id', (req: AuthenticatedRequest, res) => {
  const fileId = String(req.params.id);
  const file = db.prepare('SELECT * FROM files WHERE id = ?').get(fileId) as Record<string, unknown> | undefined;
  if (!file || file.uploaded_by !== req.userId) {
    res.status(403).json({ error: 'Only the file owner can delete this file' });
    return;
  }
  if (fs.existsSync(String(file.path))) {
    fs.unlinkSync(String(file.path));
  }
  db.prepare('DELETE FROM files WHERE id = ?').run(fileId);
  res.json({ ok: true });
});

export default router;
