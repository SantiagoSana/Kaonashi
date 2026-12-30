// «Opciones» in Gestión de Menú: copying a group to another dish through the real API, what the customer can then
// order, who may do it, the audit trail and how to undo it.
import test from 'node:test';
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';

process.env.PGLITE_DIR = 'memory';
process.env.SEED_PROFILE = 'kaonashi';
for (const k of ['DATABASE_URL', 'ENV_MASTER_SEED', 'DEMO_STAFF_PASSWORD', 'VERCEL', 'CRON_SECRET']) delete process.env[k];

const RITUALS = ['combo_totoro_alitas', 'combo_banquete_porco', 'combo_ritual_kodama'];

test('copy an option group from one dish to another', { timeout: 120000 }, async (t) => {
  const { getStore } = await import('../src/server/store');
  const { createApp } = await import('../src/server/app');
  const store = await getStore();
  const app = await createApp();
  const server = app.listen(0);
  t.after(() => server.close());
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const call = async (path: string, o: { json?: unknown; method?: string; cookie?: string; ip?: string } = {}) => {
    const r = await fetch(base + path, {
      method: o.method || (o.json === undefined ? 'GET' : 'POST'),
      headers: { 'content-type': 'application/json', 'x-forwarded-for': o.ip || '10.9.0.1', cookie: o.cookie || '' },
      body: o.json === undefined ? undefined : JSON.stringify(o.json),
    });
    return { status: r.status, body: (await r.json().catch(() => null)) as any, cookie: (r.headers.getSetCookie?.() || []).map((c) => c.split(';')[0]).join('; ') };
  };
  const login = async (username: string, password: string, ip: string) => (await call('/api/auth/staff-login', { json: { username, password }, ip })).cookie;
  const sys = await login('kaonashi_sysmaster', 'KaonashiMaster2026!', '10.9.0.2');
  const kitchen = await login('itamae_lead', 'ItamaeKitchen2026!', '10.9.0.3');
  const dish = async (id: string) => (await call('/api/menu')).body.items.find((m: any) => m.id === id);
  const copy = (id: string, json: unknown = { fromItemId: 'dish_mochis', groupId: 'filling' }, cookie = sys) => call(`/api/menu/${id}/options`, { json, cookie });
  const fillings = (await dish('dish_mochis')).modifiers.map((m: any) => m.id);

  await t.test('only who may edit prices', async () => {
    assert.equal((await copy(RITUALS[0], undefined, kitchen)).status, 403);
    assert.equal((await copy(RITUALS[0], undefined, '')).status, 401);
    assert.equal((await call(`/api/menu/${RITUALS[0]}/options/protein`, { method: 'DELETE', cookie: kitchen })).status, 403);
  });

  await t.test('the three rituals offer the mochi fillings, up to 2, and keep what they had', async () => {
    for (const id of RITUALS) {
      const before = await dish(id);
      assert.equal((await copy(id)).status, 200);
      const after = await dish(id);
      const g = after.modifierGroups.at(-1);
      assert.deepEqual([g.id, g.min, g.max, g.copiedFrom], ['filling', 1, 2, 'dish_mochis']);
      assert.deepEqual(after.modifiers.filter((m: any) => m.group === 'filling').map((m: any) => m.id), fillings);
      assert.deepEqual(after.modifiers.filter((m: any) => m.group !== 'filling'), before.modifiers || []);
      assert.equal(after.price, before.price);
    }
  });

  await t.test('an order keeps two fillings and never a third', async () => {
    const r = await call('/api/orders', { json: { items: [{ menuItemId: 'combo_banquete_porco', qty: 1, selectedModifiers: fillings.slice(1, 4).map((id: string) => ({ id })) }], type: 'takeaway', guestInfo: { name: 'Prueba', phone: '3001234567' }, paymentMethod: 'cash' } });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.deepEqual(r.body.order.items[0].selectedModifiers.map((m: any) => m.id), fillings.slice(1, 3));
    assert.equal(r.body.order.totalMinor, 138600);
  });

  await t.test('refusals: twice, unknown group, unknown dish, bad body', async () => {
    const again = await copy(RITUALS[0]);
    assert.deepEqual([again.status, again.body.error], [409, 'GROUP_ALREADY_THERE']);
    assert.equal((await copy('dish_boh_maki', { fromItemId: 'dish_mochis', groupId: 'nope' })).status, 404);
    assert.equal((await copy('dish_boh_maki', { fromItemId: 'nope', groupId: 'filling' })).status, 404);
    assert.equal((await copy('nope')).status, 404);
    assert.equal((await copy('dish_boh_maki', {})).status, 400);
  });

  await t.test('undo: only what was copied, and not while a recipe uses it', async () => {
    const remove = (id: string, group: string) => call(`/api/menu/${id}/options/${group}`, { method: 'DELETE', cookie: sys });
    const printed = await remove('combo_ritual_kodama', 'spice');
    assert.deepEqual([printed.status, printed.body.error], [409, 'GROUP_NOT_COPIED']);
    await store.recipeLines.create({ id: 'rl_test', restaurantId: 'kaonashi', menuItemId: 'combo_ritual_kodama', sku: 'MOCHI-FLOUR', modifierId: fillings[0], qty: 1 } as any);
    assert.equal((await remove('combo_ritual_kodama', 'filling')).body.error, 'OPTION_IN_RECIPE');
    assert.equal((await remove('combo_banquete_porco', 'filling')).status, 200);
    const after = await dish('combo_banquete_porco');
    assert.deepEqual([after.modifierGroups, after.modifiers], [[], []]);
  });

  await t.test('every change is in the audit log, with before and after', async () => {
    const rows = await store.sql(`SELECT * FROM audit_log ORDER BY 1`);
    const find = (action: string) => rows.filter((r: any) => JSON.stringify(r).includes(action));
    assert.equal(find('menu.copy_options').length, 3);
    assert.equal(find('menu.remove_options').length, 1);
    assert.match(JSON.stringify(find('menu.copy_options')[0]), /Cheesecake de mora/);
  });
});
