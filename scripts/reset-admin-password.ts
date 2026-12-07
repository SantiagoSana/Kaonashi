// Gives the admin account (kaonashi_sysmaster) a new temporary password when nobody can sign in, for example
// after ENV_MASTER_SEED was saved in Vercel as a secret that can no longer be read.
//
// Run it from your own computer against the production database, and type the address yourself:
//   PowerShell:  $env:DATABASE_URL = "postgres://..."; npx tsx scripts/reset-admin-password.ts
//
// What it does: sets a random temporary password (shown once, here), forces a change on the next sign-in,
// closes the account's open sessions, lifts the sign-in lockout of the account, and writes it to the audit log.
// It touches nothing else: it does not seed, migrate or read any other data.
import crypto from 'node:crypto';
import { getDb } from '../src/server/db';
import { Store } from '../src/server/store';
import { hashPassword } from '../src/lib/security/password';
import { audit } from '../src/server/security';

const USERNAME = process.argv[2] || 'kaonashi_sysmaster';

if (!process.env.DATABASE_URL) {
  console.error('Falta DATABASE_URL: es la dirección de la base de datos de Neon (Neon → tu proyecto → Connection string).');
  process.exit(1);
}

const store = new Store(getDb);
const users = await store.staffUsers.find({ username: USERNAME }, { limit: 2 });
if (users.length !== 1) {
  console.error(`No encontré la cuenta "${USERNAME}" en esa base de datos. ¿Es la base de producción?`);
  process.exit(1);
}
const user = users[0];

// Easy to type, hard to guess: 4 groups of 5 characters without look-alikes (≈ 98 bits).
const ALPHABET = '23456789abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ';
const group = () => Array.from(crypto.randomBytes(5), (b) => ALPHABET[b % ALPHABET.length]).join('');
const temporary = `${group()}-${group()}-${group()}-${group()}`;

const h = hashPassword(temporary);
await store.staffUsers.update(user.id, { passwordHash: h.hash, salt: h.salt, mustChangePassword: true, updatedAt: new Date().toISOString() } as any);
await store.sql(`UPDATE sessions SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL`, [user.id]);
await store.sql(`DELETE FROM rate_limits WHERE key = $1`, [`login:user:${USERNAME}`]);
await audit(store, { actor: 'script:reset-admin-password', role: 'system', action: 'auth.password_reset', resource: user.id, outcome: 'success', details: { username: USERNAME, mustChangePassword: true } });

console.log('');
console.log(`Listo. Contraseña temporal de ${USERNAME}:`);
console.log('');
console.log(`    ${temporary}`);
console.log('');
console.log('Úsala una sola vez en /login: la app te pedirá crear una nueva. No la compartas ni la guardes.');
process.exit(0);
