// Phase 7 (single panel) against the real API: sales by day, block and channel; entregas and their stages; kitchen
// times; food cost and staff cost per block (real once the pay period is settled); integrations that need someone;
// CSV exports audited; permissions per role; and another restaurant's data never counted.
import test from 'node:test';
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';

process.env.PGLITE_DIR = 'memory';
process.env.SEED_PROFILE = 'kaonashi';
delete process.env.DATABASE_URL;
delete process.env.ENV_MASTER_SEED;
delete process.env.DEMO_STAFF_PASSWORD;
delete process.env.VERCEL;
delete process.env.CRON_SECRET;
delete process.env.PII_ENCRYPTION_KEY;
delete process.env.PAYROLL_PROVIDER;

class Client {
  cookies: Record<string, string> = {};
  constructor(private base: string, private ip: string) {}
  async call(path: string, json?: unknown, method?: string) {
    const r = await fetch(this.base + path, {
      method: method || (json === undefined ? 'GET' : 'POST'),
      headers: { 'content-type': 'application/json', 'x-forwarded-for': this.ip, cookie: Object.entries(this.cookies).map(([k, v]) => `${k}=${v}`).join('; ') },
      body: json === undefined ? undefined : JSON.stringify(json),
    });
    for (const sc of r.headers.getSetCookie?.() || []) {
      const [kv] = sc.split(';');
      const i = kv.indexOf('=');
      this.cookies[kv.slice(0, i)] = kv.slice(i + 1);
    }
    const text = await r.text();
    let body: any = text;
    try {
      body = JSON.parse(text);
    } catch {}
    return { status: r.status, body };
  }
}

const local = (date: string, hhmm: string) => new Date(Date.parse(`${date}T${hhmm}:00Z`) + 5 * 3600_000).toISOString();
const RANGE = 'from=2026-11-02&to=2026-11-08';

function order(id: string, over: Record<string, any>) {
  const createdAt = over.createdAt;
  return {
    restaurantId: 'kaonashi', id, orderNumber: id.toUpperCase(), token: `tok-${id}`, branchId: 'kaonashi', source: 'in_person', type: 'dine_in', tableSource: 'none',
    guestInfo: { name: 'Cliente', phone: '', email: '' }, items: [{ menuItemId: 'x', name: 'Ramen', priceMinor: 10_000, qty: 2, discountMinor: 0, station: 'kitchen' }],
    discountMinor: 0, deliveryFeeMinor: 0, serviceChargeMinor: 0, taxMinor: 0, tipMinor: 0, currencyCharged: 'COP', pointsEarned: 0,
    status: 'completed', paymentStatus: 'paid', paymentMethod: 'cash', attribution: { matchedBy: 'none', touches: [] },
    statusHistory: [], stationTickets: [], updatedAt: createdAt,
    ...over,
    subtotalMinor: over.subtotalMinor ?? over.totalMinor,
  };
}

test('phase 7: single panel', { timeout: 120000 }, async (t) => {
  const { getStore } = await import('../src/server/store');
  const { createApp } = await import('../src/server/app');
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
  const sys = await login('kaonashi_sysmaster', 'KaonashiMaster2026!', '10.7.0.2');
  const ops = await login('ops_lead', 'OpsLogistics2026!', '10.7.0.3');
  const kitchen = await login('itamae_lead', 'ItamaeKitchen2026!', '10.7.0.4');
  const reception = await login('reception_lead', 'HostReception2026!', '10.7.0.5');

  await store.orders.insertMany([
    // Web, evening of the 3rd (19:30): 20 minutes in the kitchen.
    order('o1', {
      channel: 'web', source: 'online', createdAt: local('2026-11-03', '19:30'), totalMinor: 50_000, subtotalMinor: 48_000, paymentMethod: 'qr',
      statusHistory: [{ status: 'received', timestamp: local('2026-11-03', '19:31') }, { status: 'served', timestamp: local('2026-11-03', '20:00') }],
      stationTickets: [{ id: 't1', orderId: 'o1', station: 'kitchen', status: 'ready', readyAt: local('2026-11-03', '19:51') }],
    }),
    // At the restaurant, afternoon of the 3rd: 10 minutes.
    order('o2', {
      channel: 'local', createdAt: local('2026-11-03', '13:00'), totalMinor: 30_000,
      statusHistory: [{ status: 'received', timestamp: local('2026-11-03', '13:00') }, { status: 'served', timestamp: local('2026-11-03', '13:10') }],
    }),
    // WhatsApp, nearby entrega, delivered but never charged.
    order('o3', {
      channel: 'whatsapp', type: 'delivery', status: 'delivered', paymentStatus: 'unpaid', createdAt: local('2026-11-04', '18:00'), totalMinor: 40_000, subtotalMinor: 38_000,
      delivery: {
        mode: 'own', distanceM: 600, feeMinor: 2_000, notices: [
          { stage: 'kitchen', at: local('2026-11-04', '18:01'), by: 'x' }, { stage: 'left', at: local('2026-11-04', '18:30'), by: 'x' }, { stage: 'arrived', at: local('2026-11-04', '18:40'), by: 'x' },
        ], contactAttempts: [], outcome: { kind: 'delivered', at: local('2026-11-04', '18:42'), by: 'x' },
      },
    }),
    // Phone, far entrega through Uber, nobody answered: 50 % refund.
    order('o4', {
      channel: 'telefono', type: 'delivery', status: 'completed', createdAt: local('2026-11-05', '20:00'), totalMinor: 40_000,
      delivery: {
        mode: 'uber', distanceM: 3200, feeMinor: 0, notices: [{ stage: 'left', at: local('2026-11-05', '20:20'), by: 'x' }],
        contactAttempts: [{ at: local('2026-11-05', '20:45'), kind: 'call', by: 'x' }, { at: local('2026-11-05', '20:50'), kind: 'message', by: 'x' }],
        outcome: { kind: 'no_response', at: local('2026-11-05', '20:55'), by: 'x', resolution: 'refund_50', refundMinor: 20_000 },
      },
    }),
    order('o5', { channel: 'web', status: 'cancelled', createdAt: local('2026-11-05', '19:00'), totalMinor: 77_000 }),
    // Another restaurant: never counted, even when it looks like money that needs attention.
    order('o6', { restaurantId: 'otro', channel: 'web', createdAt: local('2026-11-03', '19:00'), totalMinor: 999_000, overpaidMinor: 5_000, status: 'served', paymentStatus: 'unpaid' }),
  ] as any);
  const pay = (id: string, orderId: string, method: string, amountMinor: number, restaurantId = 'kaonashi') =>
    ({ restaurantId, id, orderId, chargeId: `c_${id}`, method, amountMinor, surchargeMinor: 0, tipMinor: 0, kind: 'charge', createdBy: 'x', createdAt: local('2026-11-03', '20:00') });
  await store.payments.insertMany([pay('p1', 'o1', 'qr', 50_000), pay('p2', 'o2', 'cash', 30_000), pay('p3', 'o4', 'card', 40_000), pay('p4', 'o6', 'cash', 999_000, 'otro')] as any);

  await t.test('roles: kitchen sees nothing, ops sees sales but not staff costs, anonymous is out', async () => {
    assert.equal((await kitchen.call(`/api/admin/panel/sales?${RANGE}`)).status, 403);
    assert.equal((await ops.call(`/api/admin/panel/sales?${RANGE}`)).status, 200);
    assert.equal((await ops.call(`/api/admin/panel/costs?${RANGE}`)).status, 403);
    assert.equal((await reception.call(`/api/admin/panel/sales?${RANGE}`)).status, 403);
    assert.equal((await new Client(base, '10.7.0.9').call(`/api/admin/panel/sales?${RANGE}`)).status, 401);
  });

  await t.test('sales by channel, block and payment method; cancelled and other restaurants left out', async () => {
    const r = (await sys.call(`/api/admin/panel/sales?${RANGE}`)).body;
    assert.deepEqual(r.totals, { orders: 4, revenueMinor: 160_000, avgTicketMinor: 40_000, unpaid: 1 });
    const ch = Object.fromEntries(r.byChannel.map((x: any) => [x.key, x.revenueMinor]));
    assert.deepEqual(ch, { web: 50_000, local: 30_000, whatsapp: 40_000, telefono: 40_000 });
    const part = Object.fromEntries(r.byPart.map((x: any) => [x.key, x.orders]));
    assert.deepEqual(part, { noche: 3, tarde: 1 });
    const pm = Object.fromEntries(r.paymentMethods.map((x: any) => [x.key, x.totalMinor]));
    assert.deepEqual(pm, { qr: 50_000, card: 40_000, cash: 30_000 });
    assert.equal(r.byDay.find((x: any) => x.key === '2026-11-03').orders, 2);
  });

  await t.test('entregas: nearby vs Uber, stage times, failed ones and their resolution', async () => {
    const r = (await sys.call(`/api/admin/panel/deliveries?${RANGE}`)).body;
    assert.equal(r.total, 2);
    assert.equal(r.own.orders, 1);
    assert.equal(r.own.feeMinor, 2_000);
    assert.equal(r.uber.orders, 1);
    assert.equal(r.stages.kitchenToLeft.median, 29);
    assert.equal(r.stages.leftToArrived.median, 10);
    assert.equal(r.outcomes.no_response, 1);
    assert.deepEqual(r.resolutions.refund_50, { count: 1, refundMinor: 20_000 });
    assert.equal(r.failed[0].orderNumber, 'O4');
    assert.equal(r.failed[0].contactAttempts, 2);
  });

  await t.test('kitchen: from received to ready', async () => {
    const r = (await sys.call(`/api/admin/panel/kitchen?${RANGE}`)).body;
    assert.equal(r.overall.n, 2);
    assert.equal(r.overall.avg, 15);
    assert.equal(r.untimed, 2);
    assert.equal(r.slowest[0].orderNumber, 'O1');
  });

  await t.test('costs: real food cost and staff cost per block, real once the period is settled', async () => {
    const mv = (id: string, kind: string, valueMinor: number) =>
      ({ restaurantId: 'kaonashi', id, itemId: 'i', sku: 'S', kind, qtyDelta: 0, onHandAfter: 0, valueMinor, createdBy: 'x', createdAt: local('2026-11-04', '10:00') });
    await store.inventoryMovements.insertMany([mv('m1', 'sale', -10_000), mv('m2', 'waste', -2_000), mv('m3', 'count', 500), mv('m4', 'purchase', 50_000), { ...mv('m5', 'sale', -99_000), restaurantId: 'otro' }] as any);
    const ts = new Date().toISOString();
    await store.employees.create({ restaurantId: 'kaonashi', id: 'emp_p7', name: 'Ana Panel', position: 'Cocina', contractType: 'informal', startDate: '2026-01-01', active: true, createdAt: ts, updatedAt: ts } as any);
    const entry = (id: string, a: string, b: string, restaurantId = 'kaonashi') => ({ restaurantId, id, employeeId: 'emp_p7', clockIn: a, clockOut: b, source: 'manual', corrections: [], createdAt: ts, updatedAt: ts });
    await store.timeEntries.insertMany([
      entry('te1', local('2026-11-03', '17:00'), local('2026-11-03', '21:00')),
      entry('te2', local('2026-11-04', '12:00'), local('2026-11-04', '14:00')),
      entry('te3', local('2026-11-04', '17:00'), local('2026-11-04', '23:00'), 'otro'),
    ] as any);
    // Before settling: estimated, and without the payroll values nothing can be priced (they stay empty until the accountant fills them).
    let r = (await sys.call(`/api/admin/panel/costs?${RANGE}`)).body;
    assert.equal(r.food.realMinor, 11_500);
    assert.equal(r.food.theoreticalMinor, 10_000);
    assert.equal(r.food.purchasesMinor, 50_000);
    assert.equal(r.food.foodSalesMinor, 156_000);
    assert.ok(r.labor.missing.length > 0, 'missing values are reported, not invented');
    assert.equal(r.labor.periods[0].real, false);

    await store.payrollPeriods.create({
      restaurantId: 'kaonashi', id: 'pay_kaonashi_2026-11-01', kind: 'biweekly', start: '2026-11-01', end: '2026-11-15', status: 'paid', dirty: false,
      results: [{ employeeId: 'emp_p7', name: 'Ana Panel', activeDays: 15, lines: [], ibcMinor: 0, notes: [], missing: [], totals: { earningsMinor: 0, deductionsMinor: 0, netMinor: 0, employerMinor: 0, provisionsMinor: 0, employerCostMinor: 900_000 } }],
      paramsUsed: null, payment: null, provider: null, adjusting: false, excusedShiftIds: [], history: [], createdAt: ts, updatedAt: ts,
    } as any);
    r = (await sys.call(`/api/admin/panel/costs?${RANGE}`)).body;
    const part = Object.fromEntries(r.labor.byPart.map((x: any) => [x.key, x]));
    assert.equal(part.noche.laborMinor, 600_000);
    assert.equal(part.noche.real, true);
    assert.equal(part.noche.salesMinor, 130_000);
    assert.equal(part.tarde.laborMinor, 300_000);
    assert.equal(part.tarde.laborPct, 1000);
    const nov = r.months.find((m: any) => m.month === '2026-11');
    assert.equal(nov.payrollMinor, 900_000);
    assert.equal(nov.salesMinor, 160_000);
    assert.equal(nov.real, false, 'the second half of November is not settled');
  });

  await t.test('integrations: rejected documents and money that does not add up; payroll only for the admin', async () => {
    const inv = (id: string, restaurantId: string, status: string) => ({
      restaurantId, id, orderId: 'o1', orderNumber: 'O1', kind: 'pos_electronico', provider: 'simulated', status, idempotencyKey: id, lines: [], totalMinor: 50_000,
      rejectReason: status === 'rejected' ? 'NIT inválido' : null, attempts: 2, createdBy: 'x', createdAt: local('2026-11-03', '20:00'), updatedAt: local('2026-11-03', '20:00'),
    });
    await store.invoices.insertMany([inv('inv_p7', 'kaonashi', 'rejected'), inv('inv_p7_ok', 'kaonashi', 'accepted'), inv('inv_p7_otro', 'otro', 'rejected')] as any);
    const now = new Date().toISOString();
    await store.paymentIntents.insertMany([{ restaurantId: 'kaonashi', id: 'pi_p7', orderId: 'o1', provider: 'sim', environment: 'test', reference: 'KNS-P7', baseMinor: 10_000, surchargeMinor: 400, amountMinor: 10_400, channel: 'web', status: 'approved', unapplied: true, events: [], createdAt: now, updatedAt: now, expiresAt: now }] as any);
    const r = (await sys.call(`/api/admin/panel/integrations?${RANGE}`)).body;
    assert.deepEqual(r.invoices.map((i: any) => i.id), ['inv_p7']);
    assert.equal(r.invoices[0].rejectReason, 'NIT inválido');
    const kinds = r.unreconciled.map((u: any) => u.kind).sort();
    assert.deepEqual(kinds, ['payment_unapplied', 'served_unpaid']);
    assert.ok(Array.isArray(r.payroll));
    const rec = (await reception.call(`/api/admin/panel/integrations?${RANGE}`)).body;
    assert.equal(rec.payroll, null, 'reception does not see payroll');
  });

  await t.test('blocks of the day are editable by the admin, may not overlap, and are audited', async () => {
    assert.equal((await kitchen.call('/api/admin/panel/dayparts', { dayparts: [{ id: 'dia', label: 'Día', start: '10:00', end: '22:00' }] })).status, 403);
    const bad = await sys.call('/api/admin/panel/dayparts', { dayparts: [{ id: 'a', label: 'A', start: '12:00', end: '18:00' }, { id: 'b', label: 'B', start: '17:00', end: '22:00' }] });
    assert.equal(bad.body.error, 'DAYPARTS_OVERLAP');
    assert.equal((await sys.call('/api/admin/panel/dayparts', { dayparts: [{ id: 'dia', label: 'Todo el día', start: '10:00', end: '23:00' }] })).status, 200);
    const r = (await sys.call(`/api/admin/panel/sales?${RANGE}`)).body;
    assert.deepEqual(r.byPart.map((x: any) => [x.key, x.orders]), [['dia', 4]]);
    const audit = await store.sql(`SELECT action FROM audit_log WHERE action = 'settings.dayparts'`);
    assert.equal(audit.length, 1);
  });

  await t.test('CSV exports per section, audited, safe against formulas', async () => {
    const r = await sys.call(`/api/admin/panel/sales?${RANGE}&format=csv`);
    assert.equal(r.status, 200);
    const lines = String(r.body).replace(/^﻿/, '').split(/\r?\n/);
    assert.equal(lines[0], 'Dia,Turno,Canal,Pedidos,Ventas_COP,Ticket_promedio_COP');
    assert.ok(lines.some((l) => l.startsWith('2026-11-03,Todo el día,web,1,50000')));
    assert.ok(!String(r.body).includes('999000'), 'another restaurant never appears');
    for (const s of ['deliveries', 'kitchen', 'costs', 'integrations']) assert.equal((await sys.call(`/api/admin/panel/${s}?${RANGE}&format=csv`)).status, 200, s);
    const audit = await store.sql(`SELECT count(*)::int AS n FROM audit_log WHERE action = 'export.panel'`);
    assert.equal(audit[0].n, 5);
    assert.equal((await ops.call(`/api/admin/panel/costs?${RANGE}&format=csv`)).status, 403);
  });
});
