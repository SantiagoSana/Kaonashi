// Burned demo passwords: a real deployment (Vercel production or preview) never starts without its own staff
// passwords, and never opens a session with a published one. Local runs keep the demo defaults.
import test from 'node:test';
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { assertDeploymentPasswords, DEMO_PASSWORDS, isBurnedPassword, isRealDeployment } from '../src/lib/security/burned-passwords';

process.env.PGLITE_DIR = 'memory';
process.env.SEED_PROFILE = 'kaonashi';
delete process.env.DATABASE_URL;
delete process.env.VERCEL;
delete process.env.VERCEL_ENV;
delete process.env.ENV_MASTER_SEED;
delete process.env.DEMO_STAFF_PASSWORD;

const GOOD = { ENV_MASTER_SEED: 'Una-contraseña-larga-de-prueba-1', DEMO_STAFF_PASSWORD: 'Otra-contraseña-larga-de-prueba-2' };

test('boot check: production and preview refuse to start without both passwords', () => {
  for (const VERCEL_ENV of ['production', 'preview']) {
    assert.throws(() => assertDeploymentPasswords({ VERCEL_ENV }), /falta ENV_MASTER_SEED; falta DEMO_STAFF_PASSWORD/, VERCEL_ENV);
    assert.throws(() => assertDeploymentPasswords({ VERCEL_ENV, ENV_MASTER_SEED: GOOD.ENV_MASTER_SEED }), /falta DEMO_STAFF_PASSWORD/, VERCEL_ENV);
    assert.throws(() => assertDeploymentPasswords({ VERCEL_ENV, DEMO_STAFF_PASSWORD: GOOD.DEMO_STAFF_PASSWORD }), /falta ENV_MASTER_SEED/, VERCEL_ENV);
    assert.doesNotThrow(() => assertDeploymentPasswords({ VERCEL_ENV, ...GOOD }), VERCEL_ENV);
  }
  assert.throws(() => assertDeploymentPasswords({ VERCEL_ENV: 'preview' }), /Vercel \(Preview\).*Settings → Environment Variables \(Preview\)/);
});

test('boot check: a burned or short password is refused too', () => {
  assert.throws(
    () => assertDeploymentPasswords({ VERCEL_ENV: 'production', ENV_MASTER_SEED: DEMO_PASSWORDS.sysmaster, DEMO_STAFF_PASSWORD: GOOD.DEMO_STAFF_PASSWORD }),
    /ENV_MASTER_SEED es una de las contraseñas demo publicadas/
  );
  assert.throws(
    () => assertDeploymentPasswords({ VERCEL_ENV: 'preview', ENV_MASTER_SEED: GOOD.ENV_MASTER_SEED, DEMO_STAFF_PASSWORD: 'Corta1!' }),
    /DEMO_STAFF_PASSWORD tiene menos de 12 caracteres/
  );
});

test('boot check: local runs and vercel dev change nothing', () => {
  assert.doesNotThrow(() => assertDeploymentPasswords({}));
  assert.doesNotThrow(() => assertDeploymentPasswords({ VERCEL_ENV: 'development' }));
  assert.equal(isRealDeployment(undefined), false);
  assert.equal(isRealDeployment('development'), false);
  for (const p of Object.values(DEMO_PASSWORDS)) assert.equal(isBurnedPassword(p), true);
  assert.equal(isBurnedPassword(GOOD.ENV_MASTER_SEED), false);
});

test('boot check: the store does not open on a preview without the passwords', { timeout: 60000 }, async () => {
  process.env.VERCEL_ENV = 'preview';
  try {
    const { getStore } = await import('../src/server/store');
    await assert.rejects(getStore(), /No se puede arrancar en Vercel \(Preview\)/);
  } finally {
    delete process.env.VERCEL_ENV;
  }
});

test('login: on a real deployment a burned password is refused for any account and audited', { timeout: 90000 }, async (t) => {
  process.env.VERCEL_ENV = 'production';
  Object.assign(process.env, GOOD);
  t.after(() => {
    delete process.env.VERCEL_ENV;
    delete process.env.ENV_MASTER_SEED;
    delete process.env.DEMO_STAFF_PASSWORD;
  });
  const { createApp } = await import('../src/server/app');
  const { getStore } = await import('../src/server/store');
  const app = await createApp();
  const server = app.listen(0);
  t.after(() => server.close());
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const login = (username: string, password: string, ip: string) =>
    fetch(`${base}/api/auth/staff-login`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-forwarded-for': ip }, body: JSON.stringify({ username, password }) });

  // The account's own published password, another account's published password, and an unknown user.
  for (const [i, [username, password]] of ([
    ['kaonashi_sysmaster', DEMO_PASSWORDS.sysmaster],
    ['itamae_lead', DEMO_PASSWORDS.sysmaster],
    ['nadie', DEMO_PASSWORDS.reception],
  ] as const).entries()) {
    const r = await login(username, password, `10.8.0.${i + 2}`);
    assert.equal(r.status, 401, username);
    assert.equal(r.headers.getSetCookie?.().some((c) => c.startsWith('kns_')) ?? false, false, 'no session cookie');
    const body = await r.json();
    assert.equal(body.error, 'BURNED_PASSWORD');
    assert.equal(body.message, 'Esta contraseña fue publicada y ya no sirve. Pide al administrador que la restablezca.');
  }

  const store = await getStore();
  const rows = await store.sql(`SELECT actor, action, outcome FROM audit_log WHERE action = 'login.burned_password' ORDER BY seq`);
  assert.deepEqual(rows.map((r: any) => [r.actor, r.outcome]), [['kaonashi_sysmaster', 'denied'], ['itamae_lead', 'denied'], ['nadie', 'denied']]);

  // The deployment's own password still works, and nothing about the account was changed.
  const ok = await login('kaonashi_sysmaster', GOOD.ENV_MASTER_SEED, '10.8.0.9');
  assert.equal(ok.status, 200);
});
