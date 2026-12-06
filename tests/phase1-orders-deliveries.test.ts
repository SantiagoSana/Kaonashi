// Phase 1 (orders and deliveries) against the real API on an in-memory Postgres with the real "kaonashi" profile:
// tenant isolation, the delivery policy, permissions and the no-response rules.
import test from 'node:test';
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';

process.env.PGLITE_DIR = 'memory';
process.env.SEED_PROFILE = 'kaonashi';
delete process.env.DATABASE_URL;
delete process.env.ENV_MASTER_SEED;
delete process.env.DEMO_STAFF_PASSWORD;
delete process.env.VERCEL;

class Client {
  cookies: Record<string, string> = {};
  constructor(private base: string, private ip: string) {}
  async call(path: string, json?: unknown) {
    const r = await fetch(this.base + path, {
      method: json === undefined ? 'GET' : 'POST',
      headers: {
        'content-type': 'application/json',
        'x-forwarded-for': this.ip,
        cookie: Object.entries(this.cookies).map(([k, v]) => `${k}=${v}`).join('; '),
      },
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

test('phase 1: orders and deliveries', { timeout: 120000 }, async (t) => {
  const { getStore } = await import('../src/server/store');
  const { createApp } = await import('../src/server/app');
  const store = await getStore();
  const app = await createApp();
  const server = app.listen(0);
  t.after(() => server.close());
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

  const guest = new Client(base, '10.1.0.1');
  const login = async (username: string, password: string, ip: string) => {
    const c = new Client(base, ip);
    const r = await c.call('/api/auth/staff-login', { username, password });
    assert.equal(r.status, 200, `login ${username}: ${JSON.stringify(r.body)}`);
    return c;
  };
  const sys = await login('kaonashi_sysmaster', 'KaonashiMaster2026!', '10.1.0.2');
  const reception = await login('reception_lead', 'HostReception2026!', '10.1.0.3');
  const marketing = await login('marketing_lead', 'BtlMarketing2026!', '10.1.0.4');

  await t.test('real profile starts without invented orders and with settings', async () => {
    assert.equal(await store.orders.count(), 0);
    const s = await store.restaurantSettings.get('kaonashi');
    assert.ok(s);
    assert.equal(s!.nearRadiusM, 800);
    assert.equal(s!.nearFeeMinor, 2000);
    const menu = await store.menuItems.find({});
    assert.ok(menu.length > 0 && menu.every((m: any) => m.restaurantId === 'kaonashi'));
  });

  const status = (await guest.call('/api/restaurant/status')).body;
  const near = { lat: 4.594, lng: -74.1587 };
  const far = { lat: 4.63, lng: -74.12 };
  const delivery = { items: [{ menuItemId: 'ramen_kodama', qty: 1 }], type: 'delivery', guestInfo: { name: 'Prueba', phone: '3001234567', address: 'Calle 1' } };
  const accepted = { policyAccepted: true, policyVersion: status.policyVersion };

  await t.test('the delivery policy is enforced on the server', async () => {
    let r = await guest.call('/api/orders', { ...delivery, location: near, paymentMethod: 'cash' });
    assert.equal(r.body.error, 'POLICY_NOT_ACCEPTED');
    r = await guest.call('/api/orders', { ...delivery, location: near, paymentMethod: 'cash', policyAccepted: true, policyVersion: '1999-01-01' });
    assert.equal(r.body.error, 'POLICY_OUTDATED');
    r = await guest.call('/api/orders', { ...delivery, paymentMethod: 'cash', ...accepted });
    assert.equal(r.body.error, 'LOCATION_REQUIRED');
    r = await guest.call('/api/orders', { ...delivery, location: far, paymentMethod: 'cash', ...accepted });
    assert.equal(r.body.error, 'CASH_NOT_ALLOWED_FAR');
    r = await guest.call('/api/orders', { ...delivery, location: near, paymentMethod: 'stripe', ...accepted });
    assert.equal(r.body.error, 'PAYMENT_METHOD_UNAVAILABLE');
  });

  let orderId = '';
  await t.test('prices, fee and the card adjustment come from the server', async () => {
    const r = await guest.call('/api/orders', { ...delivery, location: near, paymentMethod: 'card', ...accepted, totalMinor: 1, deliveryFeeMinor: 0, tipMinor: 99999 });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    const o = r.body.order;
    orderId = o.id;
    assert.equal(o.deliveryFeeMinor, 2000);
    assert.equal(o.tipMinor, 0);
    assert.equal(o.taxMinor, 0);
    assert.equal(o.serviceChargeMinor, Math.round((30900 + 2000) * 0.04));
    assert.equal(o.totalMinor, 30900 + 2000 + o.serviceChargeMinor);
    assert.equal(o.paymentStatus, 'pending');
    const stored = await store.orders.get(o.id);
    assert.equal((stored as any).restaurantId, 'kaonashi');
    assert.equal((stored as any).channel, 'web');
    assert.equal(stored!.delivery!.distanceM % 10, 0, 'only the rounded distance is stored');
    assert.equal(JSON.stringify(stored).includes('74.1587'), false, 'customer coordinates are not stored');
  });

  await t.test('permissions: guests and marketing cannot run deliveries', async () => {
    assert.equal((await guest.call(`/api/orders/${orderId}/delivery`, { action: 'arrived' })).status, 401);
    assert.equal((await marketing.call(`/api/orders/${orderId}/delivery`, { action: 'arrived' })).status, 403);
    assert.equal((await marketing.call(`/api/orders/${orderId}/payment`, {})).status, 403);
    assert.equal((await reception.call('/api/admin/settings', { nearRadiusM: 900 })).status, 403);
  });

  await t.test('no-response rules: wait, contact attempts, then a resolution', async () => {
    for (const st of ['received', 'preparing', 'quality_check', 'out_for_delivery']) {
      const r = await sys.call(`/api/orders/${orderId}/status`, { status: st });
      assert.equal(r.status, 200, `${st}: ${JSON.stringify(r.body)}`);
    }
    let r = await reception.call(`/api/orders/${orderId}/delivery`, { action: 'no_response', resolution: 'refund_50' });
    assert.notEqual(r.status, 200);
    r = await reception.call(`/api/orders/${orderId}/delivery`, { action: 'arrived' });
    assert.equal(r.status, 200);
    assert.deepEqual(r.body.order.delivery.notices.map((n: any) => n.stage), ['kitchen', 'left', 'arrived']);
    r = await reception.call(`/api/orders/${orderId}/delivery`, { action: 'no_response', resolution: 'refund_50' });
    assert.equal(r.body.error, 'WAIT_NOT_OVER');

    // Move the arrival back in time instead of waiting ten minutes.
    const o = (await store.orders.get(orderId))!;
    await store.orders.update(orderId, { delivery: { ...o.delivery!, arrivedAt: new Date(Date.now() - 11 * 60000).toISOString() } } as any);
    r = await reception.call(`/api/orders/${orderId}/delivery`, { action: 'no_response', resolution: 'refund_50' });
    assert.notEqual(r.status, 200, 'contact attempts are required first');
    r = await reception.call(`/api/orders/${orderId}/delivery`, { action: 'delivered' });
    assert.notEqual(r.status, 200, 'a late delivery needs a reason');

    assert.equal((await reception.call(`/api/orders/${orderId}/delivery`, { action: 'contact', kind: 'message' })).status, 200);
    assert.equal((await reception.call(`/api/orders/${orderId}/delivery`, { action: 'contact', kind: 'call' })).status, 200);
    r = await reception.call(`/api/orders/${orderId}/delivery`, { action: 'no_response', resolution: 'refund_50', refundMinor: 1 });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    const outcome = r.body.order.delivery.outcome;
    assert.equal(outcome.resolution, 'refund_50');
    assert.equal(outcome.refundMinor, Math.round(r.body.order.totalMinor / 2), 'the refund is computed on the server');
  });

  await t.test('manual orders by WhatsApp go into the same queue', async () => {
    const r = await reception.call('/api/admin/orders/manual', {
      channel: 'whatsapp', type: 'delivery', items: [{ menuItemId: 'ramen_kodama', qty: 1 }],
      guestInfo: { name: 'Ana', phone: '3109876543', address: 'Cra 2' }, paymentMethod: 'transfer', distanceM: 1500,
    });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal(r.body.order.channel, 'whatsapp');
    assert.equal(r.body.order.delivery.mode, 'uber');
    assert.equal(r.body.order.delivery.policyAcceptance, 'informed_by_staff');
    const list = (await sys.call('/api/orders?type=delivery&scope=all')).body;
    const ids = (list.orders || list).map((o: any) => o.id);
    assert.ok(ids.includes(r.body.order.id) && ids.includes(orderId));
    assert.equal((await guest.call('/api/admin/orders/manual', {})).status, 401);
  });

  await t.test('tenant isolation: another restaurant’s order is invisible', async () => {
    const own = (await store.orders.get(orderId))!;
    const other = { ...own, id: 'ord_other_tenant', restaurantId: 'otro', token: 'tok-other', delivery: { ...own.delivery!, outcome: undefined } };
    await store.orders.insertMany([other as any]);
    const list = (await sys.call('/api/orders?scope=all')).body;
    assert.equal((list.orders || list).some((o: any) => o.id === 'ord_other_tenant'), false);
    assert.equal((await sys.call('/api/orders/ord_other_tenant')).status, 404);
    assert.equal((await sys.call('/api/orders/ord_other_tenant/delivery', { action: 'arrived' })).status, 404);
    assert.equal((await sys.call('/api/orders/ord_other_tenant/payment', {})).status, 404);
    assert.equal((await sys.call('/api/orders/ord_other_tenant/status', { status: 'cancelled' })).status, 404);
  });

  await t.test('a closed kitchen takes no orders', async () => {
    assert.equal((await sys.call('/api/admin/kitchen', { open: false, note: 'Hoy descansamos' })).status, 200);
    const r = await guest.call('/api/orders', { ...delivery, type: 'takeaway', paymentMethod: 'cash' });
    assert.equal(r.body.error, 'KITCHEN_CLOSED');
    assert.equal((await sys.call('/api/admin/kitchen', { open: true })).status, 200);
    assert.equal((await sys.call('/api/admin/settings', { nearRadiusM: 5 })).status, 400);
  });
});
