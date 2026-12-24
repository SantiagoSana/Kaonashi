// Child process for tests/reset-admin-password.test.ts: checks a reset through the API on the local database
// in PGLITE_DIR, prints the results as JSON and exits (a PGlite database on disk keeps the process alive).
import type { AddressInfo } from 'node:net';
import { DEMO_PASSWORDS } from '../../src/lib/security/burned-passwords';

const temporary = process.argv[2];
const { createApp } = await import('../../src/server/app');
const { getStore } = await import('../../src/server/store');
const app = await createApp();
const server = app.listen(0);
const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
const post = (p: string, body: unknown, ip: string, cookie = '') =>
  fetch(base + p, { method: 'POST', headers: { 'content-type': 'application/json', 'x-forwarded-for': ip, ...(cookie ? { cookie } : {}) }, body: JSON.stringify(body) });

const old = await post('/api/auth/staff-login', { username: 'kaonashi_sysmaster', password: DEMO_PASSWORDS.sysmaster }, '10.5.0.2');
const login = await post('/api/auth/staff-login', { username: 'kaonashi_sysmaster', password: temporary }, '10.5.0.3');
const loginBody = await login.json();
const cookie = (login.headers.getSetCookie?.() || []).map((c) => c.split(';')[0]).join('; ');
const burned = await post('/api/auth/change-password', { newPassword: DEMO_PASSWORDS.kitchen_manager }, '10.5.0.3', cookie);
const burnedBody = await burned.json();
const changed = await post('/api/auth/change-password', { newPassword: 'Nueva-Clave-Segura-2027' }, '10.5.0.3', cookie);
const store = await getStore();
const audit = await store.sql(`SELECT actor, role, action, outcome, details FROM audit_log WHERE action = 'auth.password_reset'`);

console.log(JSON.stringify({ old: old.status, login: login.status, nextStep: loginBody.nextStep, burned: [burned.status, burnedBody.error], changed: changed.status, audit }));
process.exit(0);
