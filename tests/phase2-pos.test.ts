// Phase 2 (till / POS) against the real API on an in-memory Postgres: cash shift, split and mixed charges,
// idempotency, invoicing through the provider adapter (retries, rejection, re-issue), refunds with credit notes,
// the blind cash count, permissions and tenant isolation.
import test from 'node:test';
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';

process.env.PGLITE_DIR = 'memory';
process.env.SEED_PROFILE = 'kaonashi';
delete process.env.DATABASE_URL;
delete process.env.ENV_MASTER_SEED;
delete process.env.DEMO_STAFF_PASSWORD;
delete process.env.VERCEL;
delete process.env.INVOICING_PROVIDER;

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

test('phase 2: till, charges and invoicing', { timeout: 120000 }, async (t) => {
  const { getStore } = await import('../src/server/store');
  const { createApp } = await import('../src/server/app');
  const inv = await import('../src/server/invoicing');
  const sim = new inv.SimulatedInvoicingProvider();
  inv.setInvoicingProvider(sim);
  const store = await getStore();
  const app = await createApp();
  const server = app.listen(0);
  t.after(() => server.close());
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const login = async (username: string, password: string, ip: string) => {
    const c = new Client(base, ip);
    assert.equal((await c.call('/api/auth/staff-login', { username, password })).status, 200);
    return c;
  };
  const sys = await login('kaonashi_sysmaster', 'KaonashiMaster2026!', '10.2.0.2');
  const cashier = await login('reception_lead', 'HostReception2026!', '10.2.0.3');
  const kitchen = await login('itamae_lead', 'ItamaeKitchen2026!', '10.2.0.4');
  const guest = new Client(base, '10.2.0.5');
  const key = (s: string) => `test-${s}-${Math.random().toString(36).slice(2, 10)}`;

  const newTableOrder = async (qty = 2) => {
    const r = await cashier.call('/api/admin/orders/manual', { channel: 'local', type: 'dine_in', tableNumber: '4', items: [{ menuItemId: 'ramen_kodama', qty }], guestInfo: { name: 'Mesa 4' }, paymentMethod: 'at_till' });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal(r.body.order.serviceChargeMinor, 0);
    return r.body.order;
  };

  const order = await newTableOrder();
  assert.equal(order.totalMinor, 61800);

  await t.test('no charge without an open cash shift; only cash roles open it', async () => {
    const r = await cashier.call(`/api/pos/orders/${order.id}/charge`, { idempotencyKey: key('a'), tenders: [{ method: 'cash', amountMinor: 1000 }] });
    assert.equal(r.body.error, 'CASH_SESSION_CLOSED');
    assert.equal((await kitchen.call('/api/pos/session/open', { openingFloatMinor: 100000 })).status, 403);
    assert.equal((await guest.call('/api/pos/session/open', { openingFloatMinor: 100000 })).status, 401);
    assert.equal((await cashier.call('/api/pos/session/open', { openingFloatMinor: 100000 })).status, 200);
    assert.equal((await sys.call('/api/pos/session/open', { openingFloatMinor: 5 })).body.error, 'CASH_SESSION_ALREADY_OPEN');
  });

  await t.test('the web cannot use "charge at the till"', async () => {
    const r = await guest.call('/api/orders', { items: [{ menuItemId: 'ramen_kodama', qty: 1 }], type: 'takeaway', guestInfo: { name: 'X', phone: '3001112233' }, paymentMethod: 'at_till' });
    assert.equal(r.body.error, 'PAYMENT_METHOD_UNAVAILABLE');
  });

  const k1 = key('p1');
  await t.test('split bill: first person pays cash, a retry charges nothing', async () => {
    const r = await cashier.call(`/api/pos/orders/${order.id}/charge`, { idempotencyKey: k1, tenders: [{ method: 'cash', amountMinor: 30900, receivedMinor: 50000, label: 'Persona 1' }] });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal(r.body.remainingMinor, 30900);
    assert.equal(r.body.payments[0].changeMinor, 19100);
    assert.equal(r.body.order.paymentStatus, 'pending');
    assert.equal(r.body.invoice.status, 'accepted');
    assert.equal(r.body.invoice.kind, 'pos_electronico');
    assert.match(r.body.invoice.number, /^SIM-POS-/);
    const again = await cashier.call(`/api/pos/orders/${order.id}/charge`, { idempotencyKey: k1, tenders: [{ method: 'cash', amountMinor: 30900, receivedMinor: 50000 }] });
    assert.equal(again.status, 200);
    assert.equal(again.body.replay, true);
    assert.equal((await store.payments.find({ orderId: order.id })).length, 1);
    assert.equal((await store.invoices.find({ orderId: order.id })).length, 1);
  });

  await t.test('second person pays by card with tip and asks for an invoice in their name', async () => {
    const over = await cashier.call(`/api/pos/orders/${order.id}/charge`, { idempotencyKey: key('over'), tenders: [{ method: 'card', amountMinor: 40000 }] });
    assert.equal(over.body.error, 'OVERPAYMENT');
    const r = await cashier.call(`/api/pos/orders/${order.id}/charge`, {
      idempotencyKey: key('p2'), tenders: [{ method: 'card', amountMinor: 30900, tipMinor: 3000, reference: 'datáfono 4411', label: 'Persona 2' }],
      buyer: { docType: 'CC', docNumber: '1023456789', name: 'Ana Pérez', email: 'ana@example.com' },
    });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal(r.body.invoice.kind, 'factura_electronica');
    assert.equal(r.body.invoice.buyer.docNumber, '••••6789', 'ids never leave the server whole');
    assert.equal(r.body.invoice.totalMinor, 30900 + 1236, 'the tip is not invoiced');
    const o = r.body.order;
    assert.equal(o.paymentStatus, 'paid');
    assert.equal(o.paymentMethod, 'mixed');
    assert.equal(o.serviceChargeMinor, 1236);
    assert.equal(o.tipMinor, 3000);
    assert.equal(o.totalMinor, 61800 + 1236 + 3000);
    const stored = await store.invoices.findOne({ orderId: order.id, kind: 'factura_electronica' });
    assert.equal(stored!.buyer!.docNumber, '1023456789', 'the provider gets the full id');
    assert.equal((await cashier.call(`/api/pos/orders/${order.id}/charge`, { idempotencyKey: key('x'), tenders: [{ method: 'cash', amountMinor: 1 }] })).body.error, 'ALREADY_PAID');
  });

  await t.test('refunds: only managers, never more than charged, with a credit note', async () => {
    assert.equal((await cashier.call(`/api/pos/orders/${order.id}/refund`, { idempotencyKey: key('r'), amountMinor: 10000, method: 'cash', reason: 'Plato frío' })).status, 403);
    assert.equal((await sys.call(`/api/pos/orders/${order.id}/refund`, { idempotencyKey: key('r'), amountMinor: 999999, method: 'cash', reason: 'Plato frío' })).body.error, 'REFUND_TOO_LARGE');
    const r = await sys.call(`/api/pos/orders/${order.id}/refund`, { idempotencyKey: key('r'), amountMinor: 10000, method: 'cash', reason: 'Plato frío' });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal(r.body.creditNote.kind, 'nota_credito');
    assert.equal(r.body.creditNote.status, 'accepted');
    assert.ok(r.body.creditNote.relatedInvoiceId);
    assert.equal(r.body.order.paymentStatus, 'paid', 'a partial refund keeps the order paid');
  });

  await t.test('provider down: the document waits and the retry queue sends it once', async () => {
    const o = await newTableOrder(1);
    sim.down = true;
    const r = await cashier.call(`/api/pos/orders/${o.id}/charge`, { idempotencyKey: key('qr'), tenders: [{ method: 'qr', amountMinor: 30900, reference: 'Nequi 123' }] });
    assert.equal(r.status, 200);
    assert.equal(r.body.order.paymentStatus, 'paid', 'the sale is not blocked by the provider');
    assert.equal(r.body.invoice.status, 'pending');
    assert.equal(r.body.invoice.rejectReason, 'PROVIDER_UNAVAILABLE');
    sim.down = false;
    const retry = await cashier.call(`/api/admin/invoices/${r.body.invoice.id}/retry`, {});
    assert.equal(retry.body.invoice.status, 'accepted');
    assert.equal(retry.body.invoice.rejectReason, null);
    assert.equal(retry.body.invoice.attempts, 2);
    assert.equal((await cashier.call(`/api/admin/invoices/${r.body.invoice.id}/retry`, {})).body.error, 'NOT_PENDING');
  });

  await t.test('a rejected document is re-issued as a new one, never edited', async () => {
    const o = await newTableOrder(1);
    inv.setInvoicingProvider({ name: 'simulated', automatic: true, issue: async () => ({ status: 'rejected', rejectReason: 'NIT inválido' }) });
    const r = await cashier.call(`/api/pos/orders/${o.id}/charge`, { idempotencyKey: key('t'), tenders: [{ method: 'transfer', amountMinor: 30900 }], buyer: { docType: 'NIT', docNumber: '9001', name: 'Empresa' } });
    assert.equal(r.body.invoice.status, 'rejected');
    inv.setInvoicingProvider(sim);
    const re = await cashier.call(`/api/admin/invoices/${r.body.invoice.id}/reissue`, { buyer: { docType: 'NIT', docNumber: '900123456', name: 'Empresa SAS' } });
    assert.equal(re.status, 200, JSON.stringify(re.body));
    assert.equal(re.body.invoice.status, 'accepted');
    assert.notEqual(re.body.invoice.id, r.body.invoice.id);
    const pay = await store.payments.findOne({ orderId: o.id });
    assert.equal(pay!.invoiceId, re.body.invoice.id);
    const list = (await cashier.call('/api/admin/invoices')).body;
    assert.ok(list.invoices.every((d: any) => !d.buyer || d.buyer.docNumber.startsWith('••••')));
    assert.equal((await kitchen.call('/api/admin/invoices')).status, 403);
  });

  await t.test('manual provider: the number typed from Vector POS closes the document', async () => {
    inv.setInvoicingProvider(new inv.ManualInvoicingProvider());
    const o = await newTableOrder(1);
    const r = await cashier.call(`/api/pos/orders/${o.id}/charge`, { idempotencyKey: key('m'), tenders: [{ method: 'card', amountMinor: 30900 }] });
    assert.equal(r.body.invoice.status, 'pending');
    assert.equal(r.body.invoice.provider, 'manual');
    assert.equal((await cashier.call(`/api/admin/invoices/${r.body.invoice.id}/manual`, { number: '<script>' })).status, 400);
    const m = await cashier.call(`/api/admin/invoices/${r.body.invoice.id}/manual`, { number: 'POSE-10234' });
    assert.equal(m.body.invoice.status, 'accepted');
    assert.equal(m.body.invoice.number, 'POSE-10234');
    inv.setInvoicingProvider(sim);
  });

  await t.test('deliveries confirmed by staff go through the same charge (cash needs the open shift)', async () => {
    const pv = (await guest.call('/api/restaurant/status')).body.policyVersion;
    const d = await guest.call('/api/orders', { items: [{ menuItemId: 'ramen_kodama', qty: 1 }], type: 'delivery', guestInfo: { name: 'P', phone: '3001234567', address: 'Calle 1' }, location: { lat: 4.594, lng: -74.1587 }, paymentMethod: 'transfer', policyAccepted: true, policyVersion: pv });
    assert.equal(d.status, 200, JSON.stringify(d.body));
    const r = await cashier.call(`/api/orders/${d.body.order.id}/payment`, { reference: 'Bancolombia 77' });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal(r.body.order.paymentStatus, 'paid');
    assert.equal(r.body.order.totalMinor, 30900 + 2000);
    assert.equal((await store.invoices.find({ orderId: d.body.order.id })).length, 1);
  });

  await t.test('blind count at closing: differences need a note', async () => {
    assert.equal((await cashier.call('/api/pos/session/movement', { kind: 'out', amountMinor: 5000, reason: 'Hielo' })).status, 200);
    const s = (await cashier.call('/api/pos/session')).body;
    assert.ok(s.session && s.expectedMinor === undefined && s.session.expectedMinor === undefined, 'expected amounts stay hidden while open');
    const expectedCash = 100000 + 30900 - 10000 - 5000;
    const bad = await cashier.call('/api/pos/session/close', { counted: { cash: expectedCash - 900, card: 0, qr: 0, transfer: 0 } });
    assert.equal(bad.body.error, 'NOTE_REQUIRED');
    assert.equal(bad.body.expectedMinor.cash, expectedCash);
    assert.equal(bad.body.expectedMinor.card, 30900 + 1236 + 3000 + 30900 + 1236);
    assert.equal(bad.body.expectedMinor.qr, 30900);
    assert.equal(bad.body.expectedMinor.transfer, 30900 + 32900);
    const ok = await cashier.call('/api/pos/session/close', { counted: { cash: expectedCash - 900, card: bad.body.expectedMinor.card, qr: 30900, transfer: 63800 }, note: 'Faltan 900 de vueltas' });
    assert.equal(ok.status, 200, JSON.stringify(ok.body));
    assert.equal(ok.body.session.differenceMinor.cash, -900);
    assert.equal((await cashier.call('/api/pos/session')).body.session, null);
  });

  await t.test('tenant isolation on the till', async () => {
    const own = (await store.orders.get(order.id))!;
    await store.orders.insertMany([{ ...own, id: 'ord_pos_other', restaurantId: 'otro', paymentStatus: 'pending' } as any]);
    await store.invoices.insertMany([{ ...(await store.invoices.findOne({ orderId: order.id }))!, id: 'inv_other', restaurantId: 'otro', orderId: 'ord_pos_other', status: 'pending' }]);
    assert.equal((await sys.call('/api/pos/orders/ord_pos_other')).status, 404);
    assert.equal((await sys.call('/api/pos/orders/ord_pos_other/charge', { idempotencyKey: key('o'), tenders: [{ method: 'qr', amountMinor: 100 }] })).status, 404);
    assert.equal((await sys.call('/api/pos/orders/ord_pos_other/refund', { idempotencyKey: key('o'), amountMinor: 100, method: 'qr', reason: 'prueba' })).status, 404);
    assert.equal((await sys.call('/api/admin/invoices/inv_other/retry', {})).status, 404);
    const pos = (await sys.call('/api/pos/orders')).body.orders;
    assert.equal(pos.some((o: any) => o.id === 'ord_pos_other'), false);
    const list = (await sys.call('/api/admin/invoices')).body.invoices;
    assert.equal(list.some((d: any) => d.id === 'inv_other'), false);
  });
});
