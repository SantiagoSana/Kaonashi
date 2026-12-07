// The /u/:token page must really save the opt-out and the erasure (it used to only change the screen).
import test from 'node:test';
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { unsubscribeToken, verifyUnsubscribeToken } from '../src/lib/unsubscribe';

process.env.PGLITE_DIR = 'memory';
process.env.SEED_PROFILE = 'kaonashi';
delete process.env.DATABASE_URL;
delete process.env.ENV_MASTER_SEED;
delete process.env.DEMO_STAFF_PASSWORD;
delete process.env.VERCEL;

test('unsubscribe token: signed, bound to its lead, tamper-proof', () => {
  const tok = unsubscribeToken('lead_abc', 's3cret');
  assert.equal(verifyUnsubscribeToken(tok, 's3cret'), 'lead_abc');
  assert.equal(verifyUnsubscribeToken(tok, 'other-secret'), null);
  assert.equal(verifyUnsubscribeToken(tok.replace('lead_abc', 'lead_xyz'), 's3cret'), null);
  assert.equal(verifyUnsubscribeToken(tok.slice(0, -1) + (tok.endsWith('A') ? 'B' : 'A'), 's3cret'), null);
  assert.equal(verifyUnsubscribeToken('lead_abc', 's3cret'), null);
  assert.equal(verifyUnsubscribeToken('', 's3cret'), null);
});

test('unsubscribe page: opt-out and erasure are saved on the server', { timeout: 120000 }, async (t) => {
  const { getStore } = await import('../src/server/store');
  const { createApp } = await import('../src/server/app');
  const { getEnv } = await import('../src/lib/env');
  const store = await getStore();
  const app = await createApp();
  const server = app.listen(0);
  t.after(() => server.close());
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const call = async (path: string, post = false) => {
    const r = await fetch(base + path, { method: post ? 'POST' : 'GET', headers: { 'x-forwarded-for': '10.9.0.1' } });
    return { status: r.status, body: await r.json().catch(() => null) };
  };

  const now = new Date().toISOString();
  const lead = (id: string, campaignId: string, email: string) =>
    store.leads.create({ id, campaignId, name: 'Ana', emailNormalized: email, language: 'es', consent: { marketing: true, privacyVersion: 'v1.0', timestamp: now, ipHash: 'x' }, attribution: {} as any, status: 'coupon_issued', createdAt: now } as any);
  await lead('lead_u1', 'camp_a', 'ana@example.com');
  await lead('lead_u2', 'camp_b', 'ana@example.com'); // same person, another campaign
  await lead('lead_u3', 'camp_a', 'otra@example.com'); // someone else
  await store.couponClaims.create({ id: 'cl_u1', couponId: 'c', walletId: 'w', sessionId: '', leadId: 'lead_u2', emailNormalized: 'ana@example.com', attribution: {} as any, status: 'claimed', claimedAt: now, expiresAt: now } as any);

  const secret = getEnv().SESSION_SECRET;
  const tok = unsubscribeToken('lead_u1', secret);

  assert.equal((await call('/api/u/lead_u1.forged')).status, 404, 'forged link is rejected');
  assert.equal((await call(`/api/u/${unsubscribeToken('lead_none', secret)}/unsubscribe`, true)).status, 404, 'unknown lead');
  assert.deepEqual((await call(`/api/u/${tok}`)).body, { state: 'subscribed' });

  const u = await call(`/api/u/${tok}/unsubscribe`, true);
  assert.equal(u.status, 200);
  assert.equal(u.body.state, 'unsubscribed');
  for (const id of ['lead_u1', 'lead_u2']) {
    const l: any = await store.leads.get(id);
    assert.equal(l.status, 'unsubscribed', id);
    assert.equal(l.consent.marketing, false, id);
    assert.ok(l.unsubscribedAt, id);
  }
  assert.equal(((await store.leads.get('lead_u3')) as any).consent.marketing, true, 'other people are untouched');
  assert.deepEqual((await call(`/api/u/${tok}`)).body, { state: 'unsubscribed' }, 'the state survives a reload');

  const e = await call(`/api/u/${tok}/erase`, true);
  assert.equal(e.body.state, 'erased');
  for (const id of ['lead_u1', 'lead_u2']) {
    const l: any = await store.leads.get(id);
    assert.ok(!l.emailNormalized && !l.name && l.erasedAt, `${id} has no contact data`);
  }
  assert.ok(!((await store.couponClaims.get('cl_u1')) as any).emailNormalized, 'coupon claim cleared');
  assert.equal(((await store.leads.get('lead_u3')) as any).emailNormalized, 'otra@example.com');

  const logs = (await store.sql(`SELECT action, details FROM audit_log WHERE action LIKE 'lead.%' ORDER BY seq`)).map((r: any) => r.action);
  assert.deepEqual(logs.filter((a: string) => a !== 'lead.unsubscribe_link'), ['lead.unsubscribe', 'lead.erase']);
  const dump = JSON.stringify((await store.sql(`SELECT details FROM audit_log WHERE action LIKE 'lead.%'`)));
  assert.ok(!dump.includes('ana@example.com'), 'no contact data in the audit log');
});
