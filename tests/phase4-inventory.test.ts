// Phase 4 (inventory tied to sales) against the real API: recipes per dish and option, deduction on every sale,
// restore on cancellation, purchases with average cost, waste with a reason, physical counts, minimum-stock alerts,
// "sold out today" on the menu, food cost, idempotent forms, roles and tenant isolation.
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
    let body: any = null;
    try {
      body = await r.json();
    } catch {}
    return { status: r.status, body };
  }
}

test('phase 4: inventory tied to sales', { timeout: 120000 }, async (t) => {
  const { getStore } = await import('../src/server/store');
  const { createApp } = await import('../src/server/app');
  const { restoreSale } = await import('../src/server/inventory');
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
  const sys = await login('kaonashi_sysmaster', 'KaonashiMaster2026!', '10.4.0.2');
  const kitchen = await login('itamae_lead', 'ItamaeKitchen2026!', '10.4.0.3');
  const reception = await login('reception_lead', 'HostReception2026!', '10.4.0.4');
  const marketing = await login('marketing_lead', 'BtlMarketing2026!', '10.4.0.5');
  let ipN = 10;
  const guest = () => new Client(base, `10.4.1.${ipN++}`);
  const order = (menuItemId: string, mods: string[] = [], qty = 1) =>
    guest().call('/api/orders', { items: [{ menuItemId, qty, selectedModifiers: mods.map((id) => ({ id })) }], type: 'takeaway', guestInfo: { name: 'Prueba', phone: `300${String(1000000 + ipN * 7919).slice(-7)}` }, paymentMethod: 'cash' });
  const item = async (sku: string) => (await store.inventoryItems.findOne({ restaurantId: 'kaonashi', sku }))!;
  const menu = async () => Object.fromEntries(((await guest().call('/api/menu')).body.items as any[]).map((m) => [m.id, m]));
  const key = (s: string) => `t4-${s}-${Math.random().toString(36).slice(2, 10)}`;

  await t.test('roles: kitchen reads and adjusts; reception and marketing do not; anonymous is out', async () => {
    assert.equal((await kitchen.call('/api/admin/inventory')).status, 200);
    assert.equal((await reception.call('/api/admin/inventory')).status, 403);
    assert.equal((await marketing.call('/api/admin/recipes')).status, 403);
    assert.equal((await guest().call('/api/admin/inventory')).status, 401);
    assert.equal((await reception.call('/api/admin/inventory/count', { lines: [{ itemId: 'x', countedQty: 1 }] })).status, 403);
  });

  await t.test('suggested catalog loads once, uncounted, and blocks nothing', async () => {
    const r = await kitchen.call('/api/admin/inventory/starter', {});
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.ok(r.body.items >= 15 && r.body.recipes > 40);
    assert.equal((await sys.call('/api/admin/inventory/starter', {})).status, 409, 'only on an empty inventory');
    const inv = (await sys.call('/api/admin/inventory')).body;
    assert.ok(inv.items.every((i: any) => i.state === 'untracked'));
    assert.equal(inv.alerts.length, 0);
    const m = await menu();
    assert.ok(Object.values(m).every((d: any) => !d.soldOutToday), 'nothing is sold out before the first count');
  });

  await t.test('an uncounted item records the sale but never stops it', async () => {
    const r = await order('ramen_kodama', ['protein_beef']);
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal((await item('BEEF')).onHand, -120);
    assert.equal((await item('BROTH')).onHand, -450);
    const moves = await store.inventoryMovements.find({ restaurantId: 'kaonashi', orderId: r.body.order.id });
    assert.deepEqual(moves.map((m) => m.sku).sort(), ['BEEF', 'BROTH', 'EGG', 'NOODLES'], 'only the chosen protein');
    assert.ok(moves.every((m) => m.kind === 'sale' && m.qtyDelta < 0));
  });

  const count = (lines: Record<string, number>, k?: string) =>
    Promise.all(Object.keys(lines).map(item)).then((items) => kitchen.call('/api/admin/inventory/count', { lines: items.map((i) => ({ itemId: i.id, countedQty: lines[i.sku] })), key: k }));

  await t.test('after a count, a missing option and then a missing base item show as sold out and stop the sale', async () => {
    assert.equal((await count({ BEEF: 100, EGG: 3, NOODLES: 5000, PORK: 2000, CHICKEN: 2000 })).status, 200);
    const beef = await item('BEEF');
    assert.equal(beef.onHand, 100);
    assert.ok(beef.countedAt);
    let m = await menu();
    assert.deepEqual(m.ramen_kodama.soldOutModifiers, ['protein_beef'], '100 g is less than one portion of beef');
    assert.ok(!m.ramen_kodama.soldOutToday, 'pork and chicken are still there');
    assert.equal((await order('ramen_kodama', ['protein_beef'])).body.error, 'ITEM_SOLD_OUT');
    assert.equal((await order('ramen_kodama', ['protein_pork'])).status, 200);

    assert.equal((await count({ BROTH: 300 })).status, 200);
    m = await menu();
    for (const id of ['ramen_kodama', 'ramen_mononoke', 'ramen_chihiro', 'ramen_kaonashi', 'ramen_porco_pagot']) assert.equal(m[id].soldOutToday, true, id);
    assert.ok(!m.dish_gyozas_nausicaa.soldOutToday);
    assert.equal((await order('ramen_kodama', ['protein_pork'])).body.error, 'ITEM_SOLD_OUT');
    assert.equal((await order('dish_gyozas_nausicaa')).status, 200, 'other dishes keep selling');
  });

  await t.test('a purchase brings dishes back, sets the average cost, and the same form twice records once', async () => {
    const broth = await item('BROTH');
    const body = { supplier: 'Cocina central', documentRef: 'REM-001', key: key('buy'), lines: [{ itemId: broth.id, qty: 10000, totalCostMinor: 50000 }] };
    const r1 = await kitchen.call('/api/admin/inventory/purchase', body);
    assert.equal(r1.status, 200, JSON.stringify(r1.body));
    const r2 = await kitchen.call('/api/admin/inventory/purchase', body);
    assert.equal(r2.body.replay, true);
    const after = await item('BROTH');
    assert.equal(after.onHand, 10300, 'counted once');
    assert.equal(after.unitCost, 5, 'unknown cost takes the purchase price');
    assert.ok(!(await menu()).ramen_kodama.soldOutToday);
    // A second purchase at another price averages with what is on the shelf.
    await kitchen.call('/api/admin/inventory/purchase', { supplier: 'Cocina central', lines: [{ itemId: broth.id, qty: 10300, totalCostMinor: 72100 }] });
    assert.equal((await item('BROTH')).unitCost, 6, '(10300×5 + 10300×7) / 20600');
  });

  await t.test('each sale takes the recipe of the dish and its option; a cancellation gives it back exactly once', async () => {
    const before = { BROTH: (await item('BROTH')).onHand, CHICKEN: (await item('CHICKEN')).onHand, EGG: (await item('EGG')).onHand };
    const r = await order('ramen_kodama', ['protein_chicken'], 2);
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal((await item('BROTH')).onHand, before.BROTH - 900);
    assert.equal((await item('CHICKEN')).onHand, before.CHICKEN - 240);
    assert.equal((await item('EGG')).onHand, before.EGG - 2);
    const c = await sys.call(`/api/orders/${r.body.order.id}/status`, { status: 'cancelled', note: 'prueba' });
    assert.equal(c.status, 200, JSON.stringify(c.body));
    assert.equal((await item('BROTH')).onHand, before.BROTH);
    assert.equal((await item('CHICKEN')).onHand, before.CHICKEN);
    const db = await store.db();
    assert.equal(await db.tx((q) => restoreSale(store, q as any, 'kaonashi', r.body.order.id, 'test')), 0, 'already given back');
    assert.equal((await item('BROTH')).onHand, before.BROTH);
    const reversals = await store.inventoryMovements.find({ restaurantId: 'kaonashi', orderId: r.body.order.id, kind: 'sale_reversal' });
    assert.equal(reversals.length, 4);
  });

  await t.test('concurrent orders never take more than what was counted', async () => {
    assert.equal((await count({ EGG: 3, BEEF: 1000 })).status, 200, 'eggs are the limit: three bowls');
    const results = await Promise.all(Array.from({ length: 6 }, () => order('ramen_mononoke', ['spice_low'])));
    assert.equal(results.filter((r) => r.status === 200).length, 3, JSON.stringify(results.map((r) => r.body?.error)));
    assert.ok(results.filter((r) => r.status !== 200).every((r) => r.body.error === 'ITEM_SOLD_OUT'));
    assert.equal((await item('EGG')).onHand, 0);
  });

  await t.test('waste needs a reason; "other" needs a note; minimum stock raises an alert', async () => {
    const chicken = await item('CHICKEN');
    assert.equal((await kitchen.call('/api/admin/inventory/waste', { itemId: chicken.id, qty: 100, reason: 'other' })).status, 400);
    assert.equal((await kitchen.call('/api/admin/inventory/waste', { itemId: chicken.id, qty: 100, reason: 'lost' })).status, 400);
    const w = await kitchen.call('/api/admin/inventory/waste', { itemId: chicken.id, qty: 600, reason: 'expired', key: key('waste') });
    assert.equal(w.status, 200);
    assert.equal(w.body.movement.qtyDelta, -600);
    const inv = (await kitchen.call('/api/admin/inventory')).body;
    const c = inv.items.find((i: any) => i.sku === 'CHICKEN');
    assert.ok(c.onHand <= c.parLevel);
    assert.equal(c.state, 'low');
    assert.ok(inv.alerts.some((a: any) => a.sku === 'CHICKEN'));
    assert.ok(inv.alerts.some((a: any) => a.sku === 'EGG' && a.state === 'out'));
  });

  await t.test('recipes: validated, replaced as a whole, and food cost follows the purchase price', async () => {
    assert.equal((await kitchen.call('/api/admin/recipes/dish_kimchi', { lines: [{ sku: 'NOPE', qty: 50 }] }, 'PUT')).body.error, 'UNKNOWN_SKU');
    assert.equal((await kitchen.call('/api/admin/recipes/dish_kimchi', { lines: [{ sku: 'BROTH', qty: 1, modifierId: 'protein_beef' }] }, 'PUT')).body.error, 'UNKNOWN_OPTION');
    const n = await kitchen.call('/api/admin/inventory/items', { name: 'Col china', unit: 'g', parLevel: 500, supplier: 'Plaza' });
    assert.equal(n.status, 200, JSON.stringify(n.body));
    assert.equal(n.body.item.sku, 'COL-CHINA');
    assert.equal((await kitchen.call('/api/admin/inventory/items', { name: 'Col china', unit: 'g' })).status, 409);
    await kitchen.call('/api/admin/inventory/purchase', { supplier: 'Plaza', lines: [{ itemId: n.body.item.id, qty: 1000, totalCostMinor: 8000 }] });
    const put = await kitchen.call('/api/admin/recipes/dish_kimchi', { lines: [{ sku: 'COL-CHINA', qty: 30 }, { sku: 'COL-CHINA', qty: 20 }] }, 'PUT');
    assert.equal(put.status, 200, JSON.stringify(put.body));
    assert.deepEqual(put.body.lines, [{ sku: 'COL-CHINA', qty: 50, modifierId: null }], 'repeated lines add up');
    const dishes = (await kitchen.call('/api/admin/recipes')).body.dishes as any[];
    const kimchi = dishes.find((d) => d.id === 'dish_kimchi');
    assert.equal(kimchi.cost.variants[0].costMinor, 400);
    assert.equal(kimchi.cost.variants[0].foodCostPct, 8.2, '400 / 4.900');
    assert.equal((await store.menuItems.get('dish_kimchi'))!.cost, 400, 'the dish cost used by analytics follows');
    const kodama = dishes.find((d) => d.id === 'ramen_kodama');
    assert.deepEqual(kodama.cost.variants.map((v: any) => v.modifierId), ['protein_pork', 'protein_chicken', 'protein_beef'], 'one cost per protein');
    assert.equal(kodama.cost.incomplete, true, 'noodles and meat have no purchase yet');
    // Once an item has moved, its unit stays: recipes and the ledger are written in it.
    assert.equal((await kitchen.call(`/api/admin/inventory/items/${(await item('BROTH')).id}`, { unit: 'L' }, 'PATCH')).body.error, 'UNIT_LOCKED');
  });

  await t.test('every change is in the ledger and the audit log', async () => {
    const moves = (await kitchen.call('/api/admin/inventory/movements')).body.movements as any[];
    for (const k of ['purchase', 'waste', 'count', 'sale', 'sale_reversal']) assert.ok(moves.some((m) => m.kind === k), k);
    const actions = (await store.sql(`SELECT action FROM audit_log WHERE action LIKE 'inventory.%' OR action = 'recipe.update'`)).map((r: any) => r.action);
    for (const a of ['inventory.starter_load', 'inventory.count', 'inventory.purchase', 'inventory.waste', 'inventory.item_create', 'recipe.update']) assert.ok(actions.includes(a), a);
  });

  await t.test('another restaurant\'s inventory is invisible and changes nothing here', async () => {
    assert.equal((await count({ EGG: 50 })).status, 200, 'our own eggs, so only the other broth could matter');
    await store.inventoryItems.create({ restaurantId: 'otro', id: 'inv_otro_broth', sku: 'BROTH', name: 'Caldo ajeno', unit: 'ml', onHand: 0, parLevel: 100, unitCost: 1, perishable: true, shelfLifeDays: 1, supplier: '', lots: [], countedAt: new Date().toISOString(), active: true });
    const inv = (await sys.call('/api/admin/inventory')).body;
    assert.ok(!inv.items.some((i: any) => i.id === 'inv_otro_broth'));
    assert.ok(!(await menu()).ramen_chihiro.soldOutToday, 'their empty broth does not sell out our ramen');
    assert.equal((await sys.call('/api/admin/inventory/items/inv_otro_broth', { parLevel: 1 }, 'PATCH')).status, 404);
    assert.equal((await sys.call('/api/admin/inventory/waste', { itemId: 'inv_otro_broth', qty: 1, reason: 'expired' })).status, 404);
    assert.equal((await sys.call('/api/admin/inventory/count', { lines: [{ itemId: 'inv_otro_broth', countedQty: 5 }] })).status, 404);
    assert.equal((await store.inventoryItems.get('inv_otro_broth'))!.onHand, 0);
  });
});
