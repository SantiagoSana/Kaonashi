// Demo-only features (code on screen, simulated Google sign-in, audit tamper demo, simulated payment gateway): locally they follow
// DEMO_MODE; on Vercel production or preview they also need SEED_PROFILE=demo-academico.
import test from 'node:test';
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { demoFeaturesAllowed } from '../src/lib/security/demo-features';

process.env.PGLITE_DIR = 'memory';
process.env.SEED_PROFILE = 'kaonashi';
process.env.DEMO_MODE = 'true';
delete process.env.DATABASE_URL;
delete process.env.VERCEL;
delete process.env.VERCEL_ENV;
delete process.env.PAYMENT_GATEWAY;
delete process.env.RESEND_API_KEY;
delete process.env.GMAIL_USER;
delete process.env.SMTP_HOST;
delete process.env.GOOGLE_CLIENT_ID;
// Own passwords, so the test also holds where real deployments refuse the published demo ones.
process.env.ENV_MASTER_SEED = 'Prueba-Demo-Sysmaster-2026';
process.env.DEMO_STAFF_PASSWORD = 'Prueba-Demo-Personal-2026';

test('rule: local follows DEMO_MODE; Vercel also needs the demo profile', () => {
  const cases: [boolean, string | undefined, string, boolean][] = [
    [true, undefined, 'kaonashi', true],
    [true, undefined, 'demo-academico', true],
    [false, undefined, 'demo-academico', false],
    [true, 'development', 'kaonashi', true], // vercel dev runs locally
    [true, 'preview', 'kaonashi', false],
    [true, 'production', 'kaonashi', false],
    [true, 'preview', 'demo-academico', true],
    [true, 'production', 'demo-academico', true],
    [false, 'preview', 'demo-academico', false],
  ];
  for (const [demoMode, vercelEnv, seedProfile, expected] of cases) {
    assert.equal(demoFeaturesAllowed({ demoMode, vercelEnv, seedProfile }), expected, `${demoMode} ${vercelEnv} ${seedProfile}`);
  }
});

test('the features follow the current environment', async () => {
  const { resetEnvCache } = await import('../src/lib/env');
  const { emailIsSimulated } = await import('../src/server/security');
  const gw = await import('../src/server/payment-gateway');
  const check = (vercelEnv: string | undefined, seedProfile: string) => {
    if (vercelEnv) process.env.VERCEL_ENV = vercelEnv;
    else delete process.env.VERCEL_ENV;
    process.env.SEED_PROFILE = seedProfile;
    resetEnvCache();
    gw.setPaymentGateway(undefined);
    return { email: emailIsSimulated(), gateway: gw.getPaymentGateway() instanceof gw.SimulatedGateway };
  };
  try {
    assert.deepEqual(check(undefined, 'kaonashi'), { email: true, gateway: true }, 'local: unchanged');
    assert.deepEqual(check('preview', 'kaonashi'), { email: false, gateway: false }, 'preview on real data');
    assert.deepEqual(check('production', 'kaonashi'), { email: false, gateway: false }, 'production on real data');
    assert.deepEqual(check('preview', 'demo-academico'), { email: true, gateway: true }, 'preview with the demo profile');
  } finally {
    delete process.env.VERCEL_ENV;
    process.env.SEED_PROFILE = 'kaonashi';
    resetEnvCache();
    gw.setPaymentGateway(undefined);
  }
});

test('API on a Vercel preview with real data: no code on screen, no simulated Google, no tamper demo, no simulated payment', { timeout: 90000 }, async (t) => {
  process.env.VERCEL_ENV = 'preview';
  const { resetEnvCache } = await import('../src/lib/env');
  const gw = await import('../src/server/payment-gateway');
  resetEnvCache();
  gw.setPaymentGateway(undefined);
  t.after(() => {
    delete process.env.VERCEL_ENV;
    resetEnvCache();
    gw.setPaymentGateway(undefined);
  });
  const { createApp } = await import('../src/server/app');
  const app = await createApp();
  const server = app.listen(0);
  t.after(() => server.close());
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const post = (path: string, body: unknown, headers: Record<string, string> = {}) =>
    fetch(base + path, { method: 'POST', headers: { 'content-type': 'application/json', 'x-forwarded-for': '10.6.0.2', ...headers }, body: JSON.stringify(body) });

  const config = await (await fetch(`${base}/api/config`)).json();
  assert.equal(config.demoMode, true, 'DEMO_MODE alone is still true');
  assert.equal(config.emailSimulated, false);
  assert.equal(config.demoTools, false);

  const otp = await post('/api/auth/otp/send', { email: 'alguien@example.com' });
  assert.equal(otp.status, 503, 'without an e-mail provider the code is refused, never shown');
  const otpBody = await otp.json();
  assert.equal(otpBody.error, 'EMAIL_NOT_CONFIGURED');
  assert.equal(otpBody.simulatedCode, undefined);

  const google = await post('/api/auth/google', { simulatedIdentity: 'a' });
  assert.equal(google.status, 400, 'no simulated Google sign-in on real data');
  assert.equal((await google.json()).error, 'GOOGLE_NOT_CONFIGURED');
  assert.equal(google.headers.getSetCookie?.().length ?? 0, 0, 'no session');

  const status = await (await fetch(`${base}/api/restaurant/status`)).json();
  assert.equal(status.onlinePayments, false, 'no simulated gateway, so online payment is hidden');
  assert.equal(gw.getPaymentGateway(), null);
  const decide = await post('/api/payments/simulated/decide', { ref: 'x', amount: 1000, sig: 'x', outcome: 'APPROVED' });
  assert.equal(decide.status, 404);

  const login = await post('/api/auth/staff-login', { username: 'kaonashi_sysmaster', password: process.env.ENV_MASTER_SEED });
  assert.equal(login.status, 200);
  const cookie = (login.headers.getSetCookie?.() || []).map((c) => c.split(';')[0]).join('; ');
  const tamper = await post('/api/audit/tamper-demo', {}, { cookie });
  assert.equal(tamper.status, 403);
  assert.equal((await tamper.json()).error, 'DEMO_ONLY');
});

test('API locally: the simulated Google sign-in still works', { timeout: 90000 }, async (t) => {
  delete process.env.VERCEL_ENV;
  const { resetEnvCache } = await import('../src/lib/env');
  resetEnvCache();
  const { createApp } = await import('../src/server/app');
  const app = await createApp();
  const server = app.listen(0);
  t.after(() => server.close());
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const config = await (await fetch(`${base}/api/config`)).json();
  assert.equal(config.demoTools, true);
  const r = await fetch(`${base}/api/auth/google`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-forwarded-for': '10.6.0.3' }, body: JSON.stringify({ simulatedIdentity: 'a' }) });
  assert.equal(r.status, 200);
  assert.equal((await r.json()).customer.email, 'mia_guest@example.com');
});
