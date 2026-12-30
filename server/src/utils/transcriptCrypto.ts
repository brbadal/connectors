import crypto from 'node:crypto';

const RAW_KEY =
  process.env.CONNECTORS_TRANSCRIPT_KEY ||
  process.env.CONNECTORS_SECRET ||
  'connectors-platform-dev-secret-key-2026';

const KEY = crypto.createHash('sha256').update(RAW_KEY).digest();

/**
 * Encrypts a transcript line using AES-256-GCM before persisting to DB.
 */
export function encryptTranscript(plaintext: string): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', KEY, iv);
  const enc = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `enc:v1:${iv.toString('base64')}:${tag.toString('base64')}:${enc.toString('base64')}`;
}

/**
 * Decrypts a stored transcript line; returns raw string if legacy plaintext.
 */
export function decryptTranscript(stored: string): string {
  if (!stored || !stored.startsWith('enc:v1:')) return stored || '';
  try {
    const [, , ivB64, tagB64, encB64] = stored.split(':');
    const decipher = crypto.createDecipheriv('aes-256-gcm', KEY, Buffer.from(ivB64, 'base64'));
    decipher.setAuthTag(Buffer.from(tagB64, 'base64'));
    const dec = Buffer.concat([decipher.update(Buffer.from(encB64, 'base64')), decipher.final()]);
    return dec.toString('utf8');
  } catch {
    return '[Unable to decrypt transcript segment]';
  }
}
