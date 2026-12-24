// Pentest findings V-01 and V-03 on the API: security headers on every response, and /api/health telling
// anonymous callers only that the service is up. Location stays allowed for the site itself (entrega pricing).
import test from 'node:test';
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';

process.env.PGLITE_DIR = 'memory';
process.env.SEED_PROFILE = 'kaonashi';
delete process.env.DATABASE_URL;
delete process.env.ENV_MASTER_SEED;
delete process.env.DEMO_STAFF_PASSWORD;
delete process.env.VERCEL;

test('security headers and a minimal health check', { timeout: 60000 }, async (t) => {
  const { createApp } = await import('../src/server/app');
  const app = await createApp();
  const server = app.listen(0);
  t.after(() => server.close());
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

  const anon = await fetch(`${base}/api/health`);
  assert.deepEqual(await anon.json(), { ok: true }, 'no backend type or record counts for anonymous callers');
  assert.equal(anon.headers.get('x-frame-options'), 'DENY');
  assert.equal(anon.headers.get('x-content-type-options'), 'nosniff');
  const pp = anon.headers.get('permissions-policy') || '';
  assert.match(pp, /geolocation=\(self\)/, 'the checkout can still ask for the customer location');
  assert.match(pp, /microphone=\(\)/);

  const login = await fetch(`${base}/api/auth/staff-login`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-forwarded-for': '10.9.0.2' }, body: JSON.stringify({ username: 'kaonashi_sysmaster', password: 'KaonashiMaster2026!' }) });
  assert.equal(login.status, 200);
  const cookie = (login.headers.getSetCookie?.() || []).map((c) => c.split(';')[0]).join('; ');
  const staff = await (await fetch(`${base}/api/health`, { headers: { cookie } })).json();
  assert.ok(Array.isArray(staff.counts), 'staff with analytics access still sees the counts');
});
