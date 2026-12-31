import { Router } from 'express';
import multer from 'multer';
import path from 'node:path';
import fs from 'node:fs';
import { v4 as uuid } from 'uuid';
import { db, uploadRoot } from '../db/database.js';
import { requireAuth, type AuthenticatedRequest } from '../utils/auth.js';

const router = Router();

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    fs.mkdirSync(uploadRoot, { recursive: true });
    cb(null, uploadRoot);
  },
  filename: (_req, file, cb) => {
    const safeName = `${Date.now()}-${uuid().slice(0, 6)}-${file.originalname.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
    cb(null, safeName);
  },
});

const upload = multer({ storage, limits: { fileSize: 100 * 1024 * 1024 } });

router.use(requireAuth);

router.get('/', async (req: AuthenticatedRequest, res) => {
  const q = String(req.query.q || '').trim().toLowerCase();
  const rows = await db.all<Record<string, unknown>>(
    `SELECT f.id, f.name, f.original_name, f.mime_type, f.size, f.path, f.uploaded_by,
            f.conversation_id, f.channel_id, f.permissions, f.shared_with, f.created_at,
            u.name as uploader_name, u.avatar_color as uploader_color
     FROM files f
     JOIN users u ON u.id = f.uploaded_by
     WHERE LOWER(f.original_name) LIKE ?
     ORDER BY f.created_at DESC`,
    `%${q}%`
  );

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

router.post(
  '/upload',
  (req, res, next) => {
    upload.single('file')(req, res, (err: any) => {
      if (err) {
        if (err.code === 'LIMIT_FILE_SIZE') {
          res.status(413).json({ error: 'File is too large (max 100 MB)' });
          return;
        }
        res.status(400).json({ error: err.message || 'Upload failed' });
        return;
      }
      next();
    });
  },
  async (req: AuthenticatedRequest, res) => {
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
  let dataBase64 = '';
  try {
    if (req.file.size <= 25 * 1024 * 1024) {
      dataBase64 = fs.readFileSync(req.file.path).toString('base64');
    }
  } catch {
    // keep disk-only fallback if read fails
  }

  await db.run(
    `INSERT INTO files (id, name, original_name, mime_type, size, path, uploaded_by, conversation_id, channel_id, permissions, shared_with, data_base64, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '[]', ?, ?)`,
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
    dataBase64,
    now
  );

  const fileRecord = await db.get<Record<string, unknown>>(
    `SELECT f.id, f.name, f.original_name, f.mime_type, f.size, f.path, f.uploaded_by,
            f.conversation_id, f.channel_id, f.permissions, f.shared_with, f.created_at,
            u.name as uploader_name, u.avatar_color as uploader_color
     FROM files f JOIN users u ON u.id = f.uploaded_by WHERE f.id = ?`,
    id
  );

  res.status(201).json({
    file: {
      ...fileRecord,
      shared_with: [],
      url: `/api/files/${id}/preview`,
      downloadUrl: `/api/files/${id}/download`,
    },
  });
});

router.get('/:id/preview', async (req: AuthenticatedRequest, res) => {
  const file = await db.get<Record<string, unknown>>('SELECT * FROM files WHERE id = ?', String(req.params.id));
  if (!file) {
    res.status(404).json({ error: 'File not found' });
    return;
  }
  res.setHeader('Content-Type', String(file.mime_type));
  if (fs.existsSync(String(file.path))) {
    res.sendFile(path.resolve(String(file.path)));
    return;
  }
  if (file.data_base64) {
    res.send(Buffer.from(String(file.data_base64), 'base64'));
    return;
  }
  res.status(404).json({ error: 'File not found' });
});

router.get('/:id/download', async (req: AuthenticatedRequest, res) => {
  const file = await db.get<Record<string, unknown>>('SELECT * FROM files WHERE id = ?', String(req.params.id));
  if (!file) {
    res.status(404).json({ error: 'File not found' });
    return;
  }
  if (fs.existsSync(String(file.path))) {
    res.download(path.resolve(String(file.path)), String(file.original_name));
    return;
  }
  if (file.data_base64) {
    res.setHeader('Content-Type', String(file.mime_type));
    res.setHeader('Content-Disposition', `attachment; filename="${String(file.original_name).replace(/"/g, '_')}"`);
    res.send(Buffer.from(String(file.data_base64), 'base64'));
    return;
  }
  res.status(404).json({ error: 'File not found' });
});

router.patch('/:id/permissions', async (req: AuthenticatedRequest, res) => {
  const fileId = String(req.params.id);
  const { permissions, sharedWith } = req.body as { permissions?: string; sharedWith?: string[] };
  const file = await db.get<Record<string, unknown>>('SELECT * FROM files WHERE id = ?', fileId);
  if (!file || file.uploaded_by !== req.userId) {
    res.status(403).json({ error: 'Only the file owner can change permissions' });
    return;
  }
  await db.run(
    'UPDATE files SET permissions = ?, shared_with = ? WHERE id = ?',
    permissions || String(file.permissions),
    JSON.stringify(sharedWith || JSON.parse(String(file.shared_with || '[]'))),
    fileId
  );
  res.json({ ok: true });
});

router.delete('/:id', async (req: AuthenticatedRequest, res) => {
  const fileId = String(req.params.id);
  const file = await db.get<Record<string, unknown>>('SELECT * FROM files WHERE id = ?', fileId);
  if (!file || file.uploaded_by !== req.userId) {
    res.status(403).json({ error: 'Only the file owner can delete this file' });
    return;
  }
  if (fs.existsSync(String(file.path))) {
    fs.unlinkSync(String(file.path));
  }
  await db.run('DELETE FROM files WHERE id = ?', fileId);
  res.json({ ok: true });
});

export default router;
