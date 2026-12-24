// Emergency reset of a staff password from the command line (scripts/reset-admin-password.ts).
// It reuses the app's own rules: the same password hashing as sign-in, the same audit chain, the same lockout key
// and the same username normalization as /auth/staff-login. The temporary password is random, so it can never be
// one of the burned demo passwords, and the account must change it on its next sign-in.
import crypto from 'node:crypto';
import { hashPassword } from '../lib/security/password';
import { isBurnedPassword } from '../lib/security/burned-passwords';
import { audit, clearRate } from './security';
import type { Store } from './store';

/** Same normalization as /auth/staff-login. */
export const normalizeUsername = (raw: string) => String(raw || '').normalize('NFKC').trim().toLowerCase().slice(0, 64);

// Easy to type, hard to guess: 4 groups of 5 characters without look-alikes (about 115 bits).
const ALPHABET = '23456789abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ';

/** Random temporary password; crypto.randomInt avoids the modulo bias of bytes % alphabet length. */
export function temporaryPassword(): string {
  for (;;) {
    const group = () => Array.from({ length: 5 }, () => ALPHABET[crypto.randomInt(ALPHABET.length)]).join('');
    const pw = `${group()}-${group()}-${group()}-${group()}`;
    if (!isBurnedPassword(pw)) return pw;
  }
}

export class StaffUserNotFound extends Error {
  constructor(public username: string) {
    super(`No encontré la cuenta "${username}" en esa base de datos.`);
  }
}

/**
 * Sets a temporary password, forces a change on the next sign-in, closes the account's open sessions, lifts the
 * account's sign-in lockout and writes the reset to the audit log. Touches nothing else.
 */
export async function resetStaffPassword(store: Store, rawUsername: string): Promise<{ username: string; temporary: string }> {
  const username = normalizeUsername(rawUsername);
  const users = username ? await store.staffUsers.find({ username }, { limit: 2 }) : [];
  if (users.length !== 1) throw new StaffUserNotFound(username);
  const user = users[0];

  const temporary = temporaryPassword();
  const h = hashPassword(temporary);
  await store.staffUsers.update(user.id, { passwordHash: h.hash, salt: h.salt, mustChangePassword: true, updatedAt: new Date().toISOString() } as any);
  await store.sql(`UPDATE sessions SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL`, [user.id]);
  // The per-account lockout of /auth/staff-login. The per-IP lockout is not touched: it expires on its own.
  await clearRate(store, `login:user:${username}`);
  await audit(store, {
    actor: 'script:reset-admin-password',
    role: 'system',
    action: 'auth.password_reset',
    resource: user.id,
    outcome: 'success',
    details: { username, mustChangeOnNextLogin: true },
  });
  return { username, temporary };
}

/** Removes any connection string (and the exact DATABASE_URL value) from a message before it is printed. */
export function redactConnection(message: string, databaseUrl = process.env.DATABASE_URL): string {
  let out = String(message);
  if (databaseUrl) out = out.split(databaseUrl).join('[DATABASE_URL]');
  out = out.replace(/\b[a-z][a-z0-9+.-]*:\/\/[^\s'"]*@[^\s'"]*/gi, '[conexión oculta]');
  try {
    const u = databaseUrl ? new URL(databaseUrl) : null;
    for (const part of [u?.password, u?.username, u?.hostname].filter((p): p is string => !!p && p.length >= 4)) {
      out = out.split(decodeURIComponent(part)).join('[oculto]');
    }
  } catch {}
  return out;
}
