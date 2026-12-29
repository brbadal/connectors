import crypto from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';
import { db } from '../db/database.js';

const SECRET = process.env.CONNECTORS_SECRET || 'connectors-platform-dev-secret-key-2026';

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [salt, key] = stored.split(':');
  if (!salt || !key) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const keyBuf = Buffer.from(key, 'hex');
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}

export interface TokenPayload {
  userId: string;
  sessionId: string;
  exp: number;
}

export function signToken(payload: TokenPayload): string {
  const data = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto.createHmac('sha256', SECRET).update(data).digest('base64url');
  return `${data}.${sig}`;
}

export function verifyToken(token: string): TokenPayload | null {
  try {
    const [data, sig] = token.split('.');
    if (!data || !sig) return null;
    const expected = crypto.createHmac('sha256', SECRET).update(data).digest('base64url');
    const sigBuf = Buffer.from(sig);
    const expBuf = Buffer.from(expected);
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
      return null;
    }
    const parsed = JSON.parse(Buffer.from(data, 'base64url').toString('utf8')) as TokenPayload;
    if (parsed.exp < Date.now()) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export interface AuthenticatedRequest extends Request {
  userId?: string;
  sessionId?: string;
}

export async function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
  const authHeader = req.headers.authorization;
  const queryToken = typeof req.query.token === 'string' ? req.query.token : undefined;
  const rawToken = authHeader?.startsWith('Bearer ') ? authHeader.slice(7) : queryToken;

  if (!rawToken) {
    res.status(401).json({ error: 'Authentication required' });
    return;
  }

  const payload = verifyToken(rawToken);
  if (!payload) {
    res.status(401).json({ error: 'Invalid or expired token' });
    return;
  }

  const session = await db.get<{ id: string }>(
    'SELECT id FROM sessions WHERE id = ? AND user_id = ?',
    payload.sessionId,
    payload.userId
  );

  if (!session) {
    res.status(401).json({ error: 'Session revoked or expired' });
    return;
  }

  req.userId = payload.userId;
  req.sessionId = payload.sessionId;
  next();
}

export function sanitizeUser(row: Record<string, unknown> | undefined) {
  if (!row) return null;
  const { password_hash: _pw, ...rest } = row;
  return {
    ...rest,
    notification_prefs:
      typeof rest.notification_prefs === 'string'
        ? JSON.parse(rest.notification_prefs)
        : rest.notification_prefs,
    privacy_prefs:
      typeof rest.privacy_prefs === 'string' ? JSON.parse(rest.privacy_prefs) : rest.privacy_prefs,
  };
}
