// Phase 3 (online payments) against the real API with the simulated gateway, which signs events with the same
// algorithm as Wompi: the order reaches the kitchen only from a verified event; forged, replayed and mismatched
// events change nothing; refunds go through the gateway exactly once; the till can collect through a QR.
import test from 'node:test';
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';

process.env.PGLITE_DIR = 'memory';
process.env.SEED_PROFILE = 'kaonashi';
delete process.env.DATABASE_URL;
delete process.env.ENV_MASTER_SEED;
delete process.env.DEMO_STAFF_PASSWORD;
delete process.env.VERCEL;
delete process.env.PAYMENT_GATEWAY;
delete process.env.CRON_SECRET;

class Client {
  cookies: Record<string, string> = {};
  constructor(private base: string, private ip: string) {}
  async call(path: string, json?: unknown) {
    const r = await fetch(this.base + path, {
      method: json === undefined ? 'GET' : 'POST',
      headers: { 'content-type': 'application/json', 'x-forwarded-for': this.ip, cookie: Object.entries(this.cookies).map(([k, v]) => `${k}=${v}`).join('; ') },
      body: json === undefined ? undefined : JSON.stringify(json),
    });
    for (const sc of r.headers.getSetCookie?.() || []) {
      const [kv] = sc.split(';');
      const i = kv.indexOf('=');
      this.cookies[kv.slice(0, i)] = kv.slice(i + 1);
    }
    let body: any = null;
    try {
      body = await r.json();
    } catch {}
    return { status: r.status, body };
  }
}

test('phase 3: online payments', { timeout: 120000 }, async (t) => {
  const { getStore } = await import('../src/server/store');
  const { createApp } = await import('../src/server/app');
  const gwMod = await import('../src/server/payment-gateway');
  const store = await getStore();
  const app = await createApp();
  const server = app.listen(0);
  t.after(() => server.close());
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const gw = gwMod.getPaymentGateway() as InstanceType<typeof gwMod.SimulatedGateway>;
  assert.ok(gw instanceof gwMod.SimulatedGateway);
  const login = async (username: string, password: string, ip: string) => {
    const c = new Client(base, ip);
    assert.equal((await c.call('/api/auth/staff-login', { username, password })).status, 200);
    return c;
  };
  const sys = await login('kaonashi_sysmaster', 'KaonashiMaster2026!', '10.3.0.2');
  const cashier = await login('reception_lead', 'HostReception2026!', '10.3.0.3');
  const guest = new Client(base, '10.3.0.5');
  const key = (s: string) => `t3-${s}-${Math.random().toString(36).slice(2, 10)}`;
  const params = (url: string) => new URL(url, base).searchParams;
  /** What the simulated checkout page does when the customer pays or is declined. */
  const decide = (url: string, outcome: 'APPROVED' | 'DECLINED', method = 'NEQUI') => {
    const q = params(url);
    return guest.call('/api/payments/simulated/decide', { ref: q.get('ref'), amount: q.get('amount'), sig: q.get('sig'), outcome, method });
  };
  const intentOf = async (url: string) => (await store.paymentIntents.findOne({ reference: params(url).get('ref')! }))!;

  assert.equal((await guest.call('/api/restaurant/status')).body.onlinePayments, true);

  // Web order, paid online.
  const r0 = await guest.call('/api/orders', { items: [{ menuItemId: 'ramen_kodama', qty: 1 }], type: 'takeaway', guestInfo: { name: 'Ana', phone: '3001112233' }, paymentMethod: 'online' });
  assert.equal(r0.status, 200, JSON.stringify(r0.body));
  const order = r0.body.order;
  let url: string = r0.body.checkoutUrl;
  const q = (p: string) => `${p}?t=${order.token}`;

  await t.test('the order waits for the payment: not in the kitchen, not at the till', async () => {
    assert.equal(order.status, 'awaiting_payment');
    assert.equal(order.totalMinor, 30900 + 1236, '4 % adjustment for online payment');
    assert.match(url, /^\/pago-simulado\?/);
    assert.equal(params(url).get('amount'), String((30900 + 1236) * 100), 'amounts go in cents');
    const kds = (await sys.call('/api/orders')).body.orders;
    assert.equal(kds.some((o: any) => o.id === order.id), false);
    assert.equal((await cashier.call('/api/pos/orders')).body.orders.some((o: any) => o.id === order.id), false);
    assert.equal((await cashier.call(`/api/orders/${order.id}/payment`, {})).body.error, 'CONFIRMED_BY_GATEWAY', 'no person can mark it paid');
  });

  await t.test('forged events are rejected and change nothing', async () => {
    const intent = await intentOf(url);
    const ev: any = gw.event({ id: 'sim_x', reference: intent.reference, status: 'APPROVED', amountInCents: intent.amountMinor * 100, currency: 'COP' });
    ev.data.transaction.amount_in_cents = 100; // tampered after signing
    assert.equal((await guest.call('/api/payments/webhook', ev)).status, 401);
    const noSig = { event: 'transaction.updated', data: { transaction: { id: 'x', reference: intent.reference, status: 'APPROVED', amount_in_cents: intent.amountMinor * 100, currency: 'COP' } }, timestamp: 1 };
    assert.equal((await guest.call('/api/payments/webhook', noSig)).status, 401);
    const badDecide = await guest.call('/api/payments/simulated/decide', { ref: intent.reference, amount: intent.amountMinor * 100, sig: 'f'.repeat(64), outcome: 'APPROVED' });
    assert.equal(badDecide.status, 401);
    assert.equal((await store.orders.get(order.id))!.status, 'awaiting_payment');
  });

  await t.test('declined, then retried and approved: the kitchen gets it once', async () => {
    assert.equal((await decide(url, 'DECLINED')).status, 200);
    assert.equal((await intentOf(url)).status, 'declined');
    assert.equal((await guest.call(q(`/api/orders/${order.id}/payment-status`))).body.intent.status, 'declined');
    assert.equal((await new Client(base, '10.3.0.9').call(`/api/orders/${order.id}/pay-online`, {})).status, 404, 'needs the order token');
    const retry = await guest.call(q(`/api/orders/${order.id}/pay-online`), {});
    assert.equal(retry.status, 200);
    url = retry.body.checkoutUrl;
    const ok = await decide(url, 'APPROVED');
    assert.equal(ok.body.applied, true);
    const o = (await store.orders.get(order.id))!;
    assert.equal(o.status, 'received');
    assert.equal(o.paymentStatus, 'paid');
    assert.equal(o.paymentMethod, 'online');
    assert.equal(o.totalMinor, 32136);
    const pays = await store.payments.find({ orderId: order.id });
    assert.equal(pays.length, 1);
    assert.equal(pays[0].surchargeMinor, 1236);
    assert.ok(pays[0].gatewayTransactionId && pays[0].intentId);
    assert.equal(pays[0].sessionId, undefined, 'web payments are not till money');
    const inv = await store.invoices.findOne({ orderId: order.id });
    assert.equal(inv!.status, 'accepted');
    // The same event delivered again (gateways retry): nothing more happens.
    const intent = await intentOf(url);
    const again = gw.event({ id: intent.transactionId!, reference: intent.reference, status: 'APPROVED', amountInCents: intent.amountMinor * 100, currency: 'COP' });
    const rep = await guest.call('/api/payments/webhook', again);
    assert.equal(rep.status, 200);
    assert.equal(rep.body.reason, 'ALREADY_APPLIED');
    assert.equal((await store.payments.find({ orderId: order.id })).length, 1);
  });

  await t.test('an amount that does not match the attempt is never applied', async () => {
    const r = await guest.call('/api/orders', { items: [{ menuItemId: 'ramen_kodama', qty: 1 }], type: 'takeaway', guestInfo: { name: 'B', phone: '3001112244' }, paymentMethod: 'online' });
    const intent = await intentOf(r.body.checkoutUrl);
    const ev = gw.event({ id: 'sim_mm', reference: intent.reference, status: 'APPROVED', amountInCents: 100, currency: 'COP' });
    const res = await guest.call('/api/payments/webhook', ev);
    assert.equal(res.body.reason, 'AMOUNT_MISMATCH');
    assert.equal((await store.orders.get(r.body.order.id))!.status, 'awaiting_payment');
  });

  await t.test('paid twice: the extra money is kept on record as owed back and refunded online', async () => {
    // A second checkout link from before the first was paid, paid later.
    const extra = await store.paymentIntents.create({ ...(await intentOf(url)), id: 'pi_extra', reference: `${order.orderNumber}-extra`, status: 'created', transactionId: undefined, events: [] });
    const ev = gw.event({ id: 'sim_twice', reference: extra.reference, status: 'APPROVED', amountInCents: extra.amountMinor * 100, currency: 'COP' });
    const res = await guest.call('/api/payments/webhook', ev);
    assert.equal(res.body.applied, false);
    const o = (await store.orders.get(order.id))!;
    assert.equal(o.overpaidMinor, 32136);
    const detail = (await sys.call(`/api/pos/orders/${order.id}`)).body;
    assert.equal(detail.suggestedRefundMinor, 32136);
    const rf = await sys.call(`/api/pos/orders/${order.id}/refund`, { idempotencyKey: key('twice'), amountMinor: 32136, method: 'online', reason: 'Pago duplicado' });
    assert.equal(rf.status, 200, JSON.stringify(rf.body));
    assert.equal(rf.body.creditNote, null, 'money never invoiced needs no credit note');
    assert.equal((await store.orders.get(order.id))!.overpaidMinor, 0);
    assert.equal((await sys.call(`/api/pos/orders/${order.id}`)).body.suggestedRefundMinor, 0);
  });

  await t.test('refunds through the gateway: once per key, a decline records nothing', async () => {
    const k = key('half');
    gw.refundOutcome = 'DECLINED';
    const no = await sys.call(`/api/pos/orders/${order.id}/refund`, { idempotencyKey: k, amountMinor: 16068, method: 'online', reason: 'Entrega sin respuesta' });
    assert.equal(no.status, 502);
    assert.equal(no.body.error, 'GATEWAY_REFUND_DECLINED');
    assert.equal((await store.payments.find({ orderId: order.id, kind: 'refund' })).length, 1, 'only the earlier duplicate refund');
    assert.equal((await sys.call(`/api/pos/orders/${order.id}/refund`, { idempotencyKey: k, amountMinor: 16068, method: 'online', reason: 'Entrega sin respuesta' })).body.error, 'REFUND_FAILED_USE_NEW_KEY');
    gw.refundOutcome = 'APPROVED';
    const k2 = key('half2');
    const ok = await sys.call(`/api/pos/orders/${order.id}/refund`, { idempotencyKey: k2, amountMinor: 16068, method: 'online', reason: 'Entrega sin respuesta' });
    assert.equal(ok.status, 200, JSON.stringify(ok.body));
    assert.equal(ok.body.creditNote.kind, 'nota_credito');
    const again = await sys.call(`/api/pos/orders/${order.id}/refund`, { idempotencyKey: k2, amountMinor: 16068, method: 'online', reason: 'Entrega sin respuesta' });
    assert.equal(again.status, 200);
    assert.equal((await store.payments.find({ orderId: order.id, kind: 'refund' })).length, 2, 'the retry refunded nothing more');
    assert.equal((await store.gatewayRefunds.find({ orderId: order.id, status: 'approved' })).length, 2);
    assert.equal((await sys.call(`/api/pos/orders/${order.id}/refund`, { idempotencyKey: key('big'), amountMinor: 999999, method: 'online', reason: 'Demasiado' })).body.error, 'REFUND_TOO_LARGE');
    assert.equal((await cashier.call(`/api/pos/orders/${order.id}/refund`, { idempotencyKey: key('r'), amountMinor: 100, method: 'online', reason: 'Cajero' })).status, 403);
  });

  await t.test('till: a Wompi QR for one person, charged when the event arrives, counted at closing', async () => {
    assert.equal((await cashier.call('/api/pos/session/open', { openingFloatMinor: 50000 })).status, 200);
    const m = await cashier.call('/api/admin/orders/manual', { channel: 'local', type: 'dine_in', tableNumber: '2', items: [{ menuItemId: 'ramen_kodama', qty: 2 }], guestInfo: { name: 'Mesa 2' }, paymentMethod: 'at_till' });
    const o = m.body.order;
    const link = await cashier.call(`/api/pos/orders/${o.id}/online`, { amountMinor: 30900, label: 'Persona 1' });
    assert.equal(link.status, 200, JSON.stringify(link.body));
    assert.equal(link.body.intent.amountMinor, 30900 + 1236);
    assert.equal((await cashier.call(`/api/pos/orders/${o.id}/online`, { amountMinor: 30901 })).body.error, 'OVERPAYMENT', 'open links count against what is due');
    await decide(link.body.intent.checkoutUrl, 'APPROVED', 'CARD');
    const d = (await cashier.call(`/api/pos/orders/${o.id}`)).body;
    assert.equal(d.baseDueMinor, 30900);
    assert.equal(d.payments[0].method, 'online');
    assert.ok(d.payments[0].sessionId);
    await cashier.call(`/api/pos/orders/${o.id}/charge`, { idempotencyKey: key('c'), tenders: [{ method: 'cash', amountMinor: 30900 }] });
    const close = await cashier.call('/api/pos/session/close', { counted: { cash: 0, card: 0, qr: 0, transfer: 0, online: 0 } });
    assert.equal(close.body.error, 'NOTE_REQUIRED');
    assert.equal(close.body.expectedMinor.online, 32136);
    assert.equal(close.body.expectedMinor.cash, 50000 + 30900);
  });

  await t.test('an unpaid web order is cancelled after an hour; tenant isolation of events', async () => {
    const r = await guest.call('/api/orders', { items: [{ menuItemId: 'ramen_kodama', qty: 1 }], type: 'takeaway', guestInfo: { name: 'C', phone: '3001112255' }, paymentMethod: 'online' });
    const id = r.body.order.id;
    const old = new Date(Date.now() - 2 * 3600000).toISOString();
    await store.orders.update(id, { createdAt: old } as any);
    const intent = await intentOf(r.body.checkoutUrl);
    await store.paymentIntents.update(intent.id, { expiresAt: old });
    const tick = await guest.call('/api/cron/tick');
    assert.equal(tick.status, 200);
    assert.ok(tick.body.cancelledUnpaid >= 1);
    assert.equal((await store.orders.get(id))!.status, 'cancelled');

    await store.paymentIntents.create({ ...intent, id: 'pi_other', restaurantId: 'otro', reference: 'OTRO-1', status: 'created' });
    const ev = gw.event({ id: 'sim_other', reference: 'OTRO-1', status: 'APPROVED', amountInCents: intent.amountMinor * 100, currency: 'COP' });
    assert.equal((await guest.call('/api/payments/webhook', ev)).body.reason, 'UNKNOWN_REFERENCE');
  });
});
