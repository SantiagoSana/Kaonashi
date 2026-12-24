// scripts/reset-admin-password.ts run for real (child process) against a local PGlite database, then checked
// through the API: the temporary password works once and forces a change, the old one stops working, the lockout
// is lifted, the reset is audited, and the script never prints the connection string.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { normalizeUsername, redactConnection, temporaryPassword } from '../src/server/staff-password-reset';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kns-reset-'));
const FAKE_URL = 'postgres://usuario_falso:ClaveFalsaMuyLarga123@127.0.0.1:1/kaonashi';
const baseEnv = () => {
  const env: Record<string, string> = { ...(process.env as Record<string, string>), PGLITE_DIR: dir, SEED_PROFILE: 'kaonashi' };
  for (const k of ['DATABASE_URL', 'POSTGRES_URL', 'VERCEL', 'VERCEL_ENV', 'ENV_MASTER_SEED', 'DEMO_STAFF_PASSWORD', 'APP_ENV']) delete env[k];
  return env;
};
const run = (args: string[], env: Record<string, string>) =>
  spawnSync(process.execPath, ['--import', 'tsx', ...args], { env, encoding: 'utf8', timeout: 90000 });

test('helpers: same username rule as sign-in, random temporary password, connection strings hidden', () => {
  assert.equal(normalizeUsername('  Kaonashi_SysMaster '), 'kaonashi_sysmaster');
  const a = temporaryPassword();
  assert.match(a, /^[2-9a-zA-HJ-NP-Z]{5}(-[2-9a-zA-HJ-NP-Z]{5}){3}$/);
  assert.notEqual(a, temporaryPassword());
  const msg = `connect ECONNREFUSED for ${FAKE_URL} (user usuario_falso)`;
  const out = redactConnection(msg, FAKE_URL);
  for (const leak of ['ClaveFalsaMuyLarga123', 'usuario_falso', 'postgres://']) assert.ok(!out.includes(leak), leak);
  assert.ok(!redactConnection('error at postgresql://x:y@host.neon.tech/db', undefined).includes('host.neon.tech'));
});

test('the script resets a local account and never prints DATABASE_URL', { timeout: 300000 }, (t) => {
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));

  // 1. A local database with the demo accounts, and sysmaster locked out by failed attempts.
  const seed = run(
    [
      '--eval',
      `const { getStore } = await import('./src/server/store.ts');
       const s = await getStore();
       await s.sql("INSERT INTO rate_limits (key, window_start, count, locked_until, lockouts) VALUES ('login:user:kaonashi_sysmaster', now(), 0, now() + interval '1 hour', 1)");
       process.exit(0);`,
    ],
    baseEnv()
  );
  assert.equal(seed.status, 0, seed.stderr);

  // 2. Without --local and with an unreachable DATABASE_URL: it fails without showing the address.
  const bad = run(['scripts/reset-admin-password.ts'], { ...baseEnv(), DATABASE_URL: FAKE_URL });
  assert.equal(bad.status, 1);
  const badOut = bad.stdout + bad.stderr;
  for (const leak of ['ClaveFalsaMuyLarga123', 'usuario_falso', 'postgres://', '127.0.0.1:1']) assert.ok(!badOut.includes(leak), `leaked ${leak}`);

  // 3. With --local: a DATABASE_URL in the terminal is ignored and never printed.
  const ok = run(['scripts/reset-admin-password.ts', '--local', 'Kaonashi_Sysmaster'], { ...baseEnv(), DATABASE_URL: FAKE_URL });
  assert.equal(ok.status, 0, ok.stderr);
  const okOut = ok.stdout + ok.stderr;
  for (const leak of ['ClaveFalsaMuyLarga123', 'usuario_falso', 'postgres://']) assert.ok(!okOut.includes(leak), `leaked ${leak}`);
  const temporary = ok.stdout.match(/^\s{4}(\S+)\s*$/m)?.[1];
  assert.ok(temporary, ok.stdout);
  assert.match(ok.stdout, /Contraseña temporal de kaonashi_sysmaster \(base local\)/);

  const missing = run(['scripts/reset-admin-password.ts', '--local', 'nadie'], baseEnv());
  assert.equal(missing.status, 1);
  assert.match(missing.stderr, /No encontré la cuenta "nadie"/);

  // 4. Check the result through the API, on the same database (in a child process: see tests/helpers/reset-admin-check.ts).
  const check = run(['tests/helpers/reset-admin-check.ts', temporary!], baseEnv());
  assert.equal(check.status, 0, check.stderr);
  const r = JSON.parse(check.stdout.trim().split('\n').pop()!);
  assert.equal(r.old, 401, 'the old password no longer works, and the lockout was lifted (401, not 429)');
  assert.equal(r.login, 200, 'the temporary password works');
  assert.equal(r.nextStep, 'change_password', 'and forces a change');
  assert.deepEqual(r.burned, [400, 'BURNED_PASSWORD'], 'a published demo password is not accepted as the new one');
  assert.equal(r.changed, 200);
  assert.equal(r.audit.length, 1);
  assert.equal(r.audit[0].actor, 'script:reset-admin-password');
  assert.equal(r.audit[0].role, 'system');
  assert.equal(r.audit[0].outcome, 'success');
  assert.deepEqual(r.audit[0].details, { username: 'kaonashi_sysmaster', mustChangeOnNextLogin: true });
  assert.ok(!check.stdout.includes(temporary!), 'the temporary password is not in the audit log');
});
