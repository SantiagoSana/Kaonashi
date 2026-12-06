// Wompi adapter: integrity signature (official example), event verification, environments, refunds.
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { WompiGateway } from '../src/server/payment-gateway';

const testKeys = { publicKey: 'pub_test_abc', privateKey: 'prv_test_abc', eventsSecret: 'test_events_secret123', integritySecret: 'test_integrity_secret456' };
const sha = (s: string) => crypto.createHash('sha256').update(s).digest('hex');

test('integrity signature matches the example in Wompi docs', () => {
  const gw = new WompiGateway({ publicKey: 'pub_prod_x', privateKey: 'prv_prod_x', eventsSecret: 'prod_events_x', integritySecret: 'prod_integrity_Z5mMke9x0k8gpErbDqwrJXMqsI6SFli6' });
  assert.equal(gw.integritySignature('sk8-438k4-xmxm392-sn2m', 2490000, 'COP'), '37c8407747e595535433ef8f6a811d853cd943046624a0ec04662b17bbf33bf5');
});

test('checkout link carries the signed parameters', () => {
  const gw = new WompiGateway(testKeys);
  const url = new URL(gw.checkoutUrl({ reference: 'KNS-5001-ab12', amountInCents: 3213600, currency: 'COP', redirectUrl: 'https://kaonashi.co/order/x?t=y', expiresAt: '2026-12-06T20:00:00.000Z' }));
  assert.equal(url.origin + url.pathname, 'https://checkout.wompi.co/p/');
  assert.equal(url.searchParams.get('public-key'), 'pub_test_abc');
  assert.equal(url.searchParams.get('amount-in-cents'), '3213600');
  assert.equal(url.searchParams.get('signature:integrity'), sha('KNS-5001-ab12' + '3213600' + 'COP' + '2026-12-06T20:00:00.000Z' + 'test_integrity_secret456'));
  assert.equal(url.searchParams.get('redirect-url'), 'https://kaonashi.co/order/x?t=y');
});

test('keys from different environments are refused', () => {
  assert.throws(() => new WompiGateway({ ...testKeys, privateKey: 'prv_prod_abc' }), /WOMPI_KEYS_MISMATCH/);
  assert.throws(() => new WompiGateway({ ...testKeys, eventsSecret: '' }), /WOMPI_KEYS_MISMATCH/);
});

function event(over: any = {}, secret = testKeys.eventsSecret) {
  const tx = { id: '1234-1610641025-49201', reference: 'KNS-5001-ab12', status: 'APPROVED', amount_in_cents: 3213600, currency: 'COP', payment_method_type: 'NEQUI', ...over.tx };
  const properties = ['transaction.id', 'transaction.status', 'transaction.amount_in_cents'];
  const timestamp = 1765051200;
  const checksum = sha(`${tx.id}${tx.status}${tx.amount_in_cents}${timestamp}${secret}`).toUpperCase();
  return { event: 'transaction.updated', data: { transaction: tx }, environment: 'test', signature: { properties, checksum }, timestamp, sent_at: '2026-12-06T20:00:00.000Z', ...over.body };
}

test('events: a valid signature is accepted (any hex case), tampering is not', () => {
  const gw = new WompiGateway(testKeys);
  const ok = gw.parseEvent(event(), {});
  assert.ok(ok.ok);
  if (ok.ok) assert.deepEqual(ok.tx, { id: '1234-1610641025-49201', reference: 'KNS-5001-ab12', status: 'APPROVED', amountInCents: 3213600, currency: 'COP', paymentMethodType: 'NEQUI' });
  // Amount changed after signing.
  const forged = event();
  forged.data.transaction.amount_in_cents = 100;
  assert.deepEqual(gw.parseEvent(forged, {}), { ok: false, reason: 'BAD_SIGNATURE' });
  // Signed with another secret.
  assert.deepEqual(gw.parseEvent(event({}, 'test_events_other'), {}), { ok: false, reason: 'BAD_SIGNATURE' });
  // Header must agree when present.
  assert.deepEqual(gw.parseEvent(event(), { 'x-event-checksum': 'deadbeef' }), { ok: false, reason: 'BAD_SIGNATURE' });
  const e = event();
  assert.ok(gw.parseEvent(e, { 'x-event-checksum': e.signature.checksum.toLowerCase() }).ok);
  // Production event on sandbox keys.
  assert.deepEqual(gw.parseEvent(event({ body: { environment: 'prod' } }), {}), { ok: false, reason: 'WRONG_ENVIRONMENT' });
  // Other event types are acknowledged and ignored.
  assert.deepEqual(gw.parseEvent(event({ body: { event: 'nequi_token.updated' } }), {}), { ok: false, reason: 'IGNORED_EVENT' });
  // Garbage.
  assert.deepEqual(gw.parseEvent({ hello: 1 }, {}), { ok: false, reason: 'MALFORMED' });
  assert.deepEqual(gw.parseEvent(event({ tx: { status: 'WEIRD' } }), {}), { ok: false, reason: 'MALFORMED' });
});

test('refunds call POST /v1/refunds with the private key and map the answer', async () => {
  const calls: any[] = [];
  const fake = (async (url: string, init: any) => {
    calls.push({ url, init });
    return new Response(JSON.stringify({ data: { id: 'rf_1', status: 'APPROVED' } }), { status: 201 });
  }) as any;
  const gw = new WompiGateway(testKeys, fake);
  const r = await gw.refund({ transactionId: 'tx_1', amountInCents: 1606800, reason: 'Entrega sin respuesta', reference: 'rfd_abc' });
  assert.deepEqual(r, { status: 'APPROVED', id: 'rf_1' });
  assert.equal(calls[0].url, 'https://sandbox.wompi.co/v1/refunds');
  assert.equal(calls[0].init.headers.Authorization, 'Bearer prv_test_abc');
  assert.deepEqual(JSON.parse(calls[0].init.body), { transaction_id: 'tx_1', amount_in_cents: 1606800, reason: 'Entrega sin respuesta', reference: 'rfd_abc' });
  const declined = new WompiGateway(testKeys, (async () => new Response(JSON.stringify({ error: { type: 'INPUT_VALIDATION_ERROR' } }), { status: 422 })) as any);
  assert.equal((await declined.refund({ transactionId: 'tx_1', amountInCents: 1, reason: 'x', reference: 'r' })).status, 'DECLINED');
  const down = new WompiGateway(testKeys, (async () => { throw new Error('net'); }) as any);
  assert.equal((await down.refund({ transactionId: 'tx_1', amountInCents: 1, reason: 'x', reference: 'r' })).status, 'ERROR');
});
