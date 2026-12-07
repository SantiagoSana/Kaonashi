// KAONASHI — encryption of sensitive personal data at rest (employee ids, pay, social security, bank account).
// AES-256-GCM with a key that never lives in the code. In production the key must come from PII_ENCRYPTION_KEY;
// without it the app still runs, but refuses to store sensitive data (so it is never kept in the clear or
// encrypted with a key stored next to it). In development a random key is generated once and kept in system_meta.
import crypto from 'node:crypto';
import type { Store } from './store';

const VERSION = 'v1';
let cached: Buffer | null | undefined;

const isProduction = () => process.env.APP_ENV === 'production' || Boolean(process.env.VERCEL);

export class PiiKeyMissing extends Error {
  constructor() {
    super('PII_KEY_MISSING');
  }
}

async function loadKey(store: Store): Promise<Buffer | null> {
  if (cached !== undefined) return cached;
  const raw = process.env.PII_ENCRYPTION_KEY;
  if (raw) {
    cached = crypto.createHash('sha256').update(raw).digest();
    return cached;
  }
  if (isProduction()) {
    cached = null;
    return null;
  }
  const fresh = crypto.randomBytes(32).toString('base64url');
  await store.sql(`INSERT INTO system_meta (key, value) VALUES ('dev_pii_key', to_jsonb($1::text)) ON CONFLICT (key) DO NOTHING`, [fresh]);
  const rows = await store.sql(`SELECT value FROM system_meta WHERE key = 'dev_pii_key'`);
  const stored = rows[0].value;
  cached = crypto.createHash('sha256').update(typeof stored === 'string' ? stored : JSON.stringify(stored)).digest();
  return cached;
}

/** Whether sensitive data can be stored right now (false in production without PII_ENCRYPTION_KEY). */
export async function piiAvailable(store: Store): Promise<boolean> {
  return Boolean(await loadKey(store));
}

export async function encryptJson(store: Store, value: unknown): Promise<string> {
  const key = await loadKey(store);
  if (!key) throw new PiiKeyMissing();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const ct = Buffer.concat([cipher.update(JSON.stringify(value), 'utf8'), cipher.final()]);
  return [VERSION, iv.toString('base64url'), cipher.getAuthTag().toString('base64url'), ct.toString('base64url')].join(':');
}

export async function decryptJson<T>(store: Store, payload: string | null | undefined): Promise<T | null> {
  if (!payload) return null;
  const key = await loadKey(store);
  if (!key) throw new PiiKeyMissing();
  const [v, iv, tag, ct] = payload.split(':');
  if (v !== VERSION || !iv || !tag || !ct) throw new Error('PII_FORMAT');
  const d = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(iv, 'base64url'));
  d.setAuthTag(Buffer.from(tag, 'base64url'));
  return JSON.parse(Buffer.concat([d.update(Buffer.from(ct, 'base64url')), d.final()]).toString('utf8')) as T;
}

/** For tests: forget the loaded key. */
export function resetPiiKey() {
  cached = undefined;
}
