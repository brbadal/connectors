// Client-side End-to-End Encryption (ECDH P-256 + AES-256-GCM) via Web Crypto API

const STORAGE_PREFIX = 'connectors_e2ee_keys_';

function toBase64(buf: ArrayBuffer | Uint8Array): string {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}

function fromBase64(b64: string): Uint8Array {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

export async function ensureIdentityKeyPair(userId: string): Promise<{ publicKeyJwk: string; privateKey: CryptoKey }> {
  const storageKey = `${STORAGE_PREFIX}${userId}`;
  const existing = localStorage.getItem(storageKey);

  if (existing) {
    try {
      const parsed = JSON.parse(existing) as { pub: JsonWebKey; priv: JsonWebKey };
      const privateKey = await crypto.subtle.importKey(
        'jwk',
        parsed.priv,
        { name: 'ECDH', namedCurve: 'P-256' },
        false,
        ['deriveKey', 'deriveBits']
      );
      return { publicKeyJwk: JSON.stringify(parsed.pub), privateKey };
    } catch {
      // regenerate if corrupted
    }
  }

  const keyPair = await crypto.subtle.generateKey(
    { name: 'ECDH', namedCurve: 'P-256' },
    true,
    ['deriveKey', 'deriveBits']
  );

  const pub = await crypto.subtle.exportKey('jwk', keyPair.publicKey);
  const priv = await crypto.subtle.exportKey('jwk', keyPair.privateKey);
  localStorage.setItem(storageKey, JSON.stringify({ pub, priv }));

  return { publicKeyJwk: JSON.stringify(pub), privateKey: keyPair.privateKey };
}

async function deriveSharedAesKey(myPrivateKey: CryptoKey, peerPublicKeyJwk: string): Promise<CryptoKey> {
  const peerPub = await crypto.subtle.importKey(
    'jwk',
    JSON.parse(peerPublicKeyJwk) as JsonWebKey,
    { name: 'ECDH', namedCurve: 'P-256' },
    false,
    []
  );
  return crypto.subtle.deriveKey(
    { name: 'ECDH', public: peerPub },
    myPrivateKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

/**
 * Encrypts plaintext for a list of recipients (including self so sender can also read history).
 * Format: e2ee:v1:<base64url(JSON_wrapped_keys)>:<base64(iv)>:<base64(ciphertext)>
 */
export async function encryptMessage(
  plaintext: string,
  myUserId: string,
  myPrivateKey: CryptoKey,
  recipients: Array<{ id: string; public_key?: string }>
): Promise<string> {
  const validRecipients = recipients.filter((r) => Boolean(r.public_key));
  if (validRecipients.length === 0) return plaintext;

  // Generate random per-message 256-bit AES-GCM key
  const msgKey = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt']);
  const rawMsgKey = await crypto.subtle.exportKey('raw', msgKey);

  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encoded = new TextEncoder().encode(plaintext);
  const ciphertext = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, msgKey, encoded);

  // Wrap rawMsgKey for each recipient using ECDH(myPrivateKey, recipient.public_key)
  const wrappedKeys: Record<string, string> = {};
  for (const r of validRecipients) {
    const shared = await deriveSharedAesKey(myPrivateKey, r.public_key!);
    const wrapIv = crypto.getRandomValues(new Uint8Array(12));
    const wrapped = await crypto.subtle.encrypt({ name: 'AES-GCM', iv: wrapIv }, shared, rawMsgKey);
    wrappedKeys[r.id] = `${toBase64(wrapIv)}.${toBase64(wrapped)}`;
  }

  const senderPub = recipients.find((r) => r.id === myUserId)?.public_key;
  const keysB64 = btoa(JSON.stringify({ s: myUserId, sp: senderPub, k: wrappedKeys }));
  return `e2ee:v1:${keysB64}:${toBase64(iv)}:${toBase64(ciphertext)}`;
}

export async function decryptMessage(
  payload: string,
  myUserId: string,
  myPrivateKey: CryptoKey | null,
  usersById: Map<string, { public_key?: string }>
): Promise<string> {
  if (!payload || !payload.startsWith('e2ee:v1:')) return payload;
  if (!myPrivateKey) return '🔒 Encrypted message';

  try {
    const parts = payload.split(':');
    if (parts.length !== 5) return payload;
    const meta = JSON.parse(atob(parts[2])) as { s: string; sp?: string; k: Record<string, string> };
    const iv = fromBase64(parts[3]);
    const ciphertext = fromBase64(parts[4]);

    const myEntry = meta.k[myUserId];
    const senderPub = meta.sp || usersById.get(meta.s)?.public_key;
    if (!myEntry || !senderPub) {
      return '🔒 Encrypted message (key unavailable)';
    }

    const [wrapIvB64, wrappedB64] = myEntry.split('.');
    const shared = await deriveSharedAesKey(myPrivateKey, senderPub);
    const rawMsgKey = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: fromBase64(wrapIvB64) as unknown as BufferSource },
      shared,
      fromBase64(wrappedB64) as unknown as BufferSource
    );

    const msgKey = await crypto.subtle.importKey('raw', rawMsgKey, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
    const plainBuf = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: iv as unknown as BufferSource },
      msgKey,
      ciphertext as unknown as BufferSource
    );
    return new TextDecoder().decode(plainBuf);
  } catch {
    return '🔒 Encrypted message';
  }
}

export function isEncryptedPayload(content: string): boolean {
  return Boolean(content && content.startsWith('e2ee:v1:'));
}
