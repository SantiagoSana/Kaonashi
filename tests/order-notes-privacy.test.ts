// The customer's note may carry allergies (health data): only the kitchen, the till, deliveries and administration read
// it, and it never leaves through exports, reports or the text sent to Gemini. Also: rituals with mochis declare tree nuts.
import test from 'node:test';
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { ROLE_PERMISSIONS } from '../src/lib/security/authorize';
import { DEMO_PASSWORDS } from '../src/lib/security/burned-passwords';
import { getMenuItems } from '../src/lib/data/seed-data';

process.env.PGLITE_DIR = 'memory';
process.env.SEED_PROFILE = 'kaonashi';
for (const k of ['DATABASE_URL', 'ENV_MASTER_SEED', 'DEMO_STAFF_PASSWORD', 'VERCEL', 'CRON_SECRET', 'GEMINI_API_KEY']) delete process.env[k];

const SECRET = 'ZZALERGIAMANI';

test('only kitchen, reception, operations and administration hold the notes permission', () => {
  const roles = Object.entries(ROLE_PERMISSIONS).filter(([, p]) => p.includes('orders:notes')).map(([r]) => r).sort();
  assert.deepEqual(roles, ['kitchen_manager', 'ops_subadmin', 'reception', 'sysmaster']);
  // These permissions return the whole order after an action, so whoever holds them must be allowed to read the note.
  for (const [role, perms] of Object.entries(ROLE_PERMISSIONS)) {
    if (perms.some((p) => ['kds:full', 'orders:manage', 'orders:accept_reject', 'orders:create_manual', 'payments:confirm', 'deliveries:manage', 'orders:cancel_refund'].includes(p))) {
      assert.ok(perms.includes('orders:notes'), role);
    }
  }
});

test('the note reaches only who needs it', { timeout: 180000 }, async (t) => {
  const { getStore } = await import('../src/server/store');
  const { createApp } = await import('../src/server/app');
  const { markMochiRitualNuts, MOCHI_RITUALS } = await import('../src/server/seed');
  const store = await getStore();
  const app = await createApp();
  const server = app.listen(0);
  t.after(() => { server.closeAllConnections(); server.close(); });
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const send = (path: string, json?: unknown, cookie = '', ip = '10.9.0.1') =>
    fetch(base + path, { method: json === undefined ? 'GET' : 'POST', headers: { 'content-type': 'application/json', 'x-forwarded-for': ip, cookie }, body: json === undefined ? undefined : JSON.stringify(json) });
  const login = async (username: string, role: keyof typeof DEMO_PASSWORDS, ip: string) => {
    const r = await send('/api/auth/staff-login', { username, password: DEMO_PASSWORDS[role] }, '', ip);
    assert.equal(r.status, 200, username);
    return r.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');
  };
  const staff = {
    sysmaster: await login('kaonashi_sysmaster', 'sysmaster', '10.9.0.2'),
    kitchen_manager: await login('itamae_lead', 'kitchen_manager', '10.9.0.3'),
    ops_subadmin: await login('ops_lead', 'ops_subadmin', '10.9.0.4'),
    reception: await login('reception_lead', 'reception', '10.9.0.5'),
  };
  const marketing = await login('marketing_lead', 'marketing_manager', '10.9.0.6');

  const order = async (attributed: boolean) => {
    const r = await send('/api/orders', { items: [{ menuItemId: 'dish_gyozas_nausicaa', qty: 1 }], type: 'takeaway', guestInfo: { name: 'Prueba', phone: '3001234567' }, paymentMethod: 'cash', customerNote: SECRET });
    assert.equal(r.status, 200);
    const { id } = ((await r.json()) as any).order;
    const o = (await store.orders.get(id))!;
    await store.orders.update(id, {
      updatedAt: new Date().toISOString(),
      items: o.items.map((i) => ({ ...i, specialInstructions: SECRET })),
      attribution: { first: null, last: null, model: 'last_touch', windowDays: 7, matchedBy: attributed ? 'cookie' : 'none', touchAgeHours: 0 } as any,
    });
    return id as string;
  };
  const fromCampaign = await order(true);
  const direct = await order(false);

  /** First seconds of the live stream, as text. */
  const stream = async (cookie: string) => {
    const stop = new AbortController();
    const r = await fetch(`${base}/api/stream/kds`, { headers: { cookie, 'last-event-id': '2020-01-01T00:00:00.000Z' }, signal: stop.signal });
    let text = '';
    const timer = setTimeout(() => stop.abort(), 2500);
    try {
      for await (const chunk of r.body as any) {
        text += Buffer.from(chunk).toString();
        if (text.includes(fromCampaign) && text.includes(direct)) break;
      }
    } catch {}
    clearTimeout(timer);
    stop.abort();
    return text;
  };

  await t.test('the team that prepares, charges and delivers reads it', async () => {
    for (const [role, cookie] of Object.entries(staff)) {
      assert.match(await (await send('/api/orders', undefined, cookie)).text(), new RegExp(SECRET), role);
      assert.match(await (await send(`/api/orders/${direct}`, undefined, cookie)).text(), new RegExp(SECRET), role);
    }
    assert.match(await stream(staff.kitchen_manager), new RegExp(SECRET));
  });

  await t.test('marketing: attributed orders only, without the note, in the list, the detail and the live stream', async () => {
    const list = await (await send('/api/orders', undefined, marketing)).text();
    const detail = await (await send(`/api/orders/${fromCampaign}`, undefined, marketing)).text();
    const live = await stream(marketing);
    for (const [name, body] of Object.entries({ list, detail, live })) {
      assert.ok(body.includes(fromCampaign), name);
      assert.ok(!body.includes(SECRET), name);
      assert.ok(!body.includes(direct), name);
    }
    assert.equal((await send(`/api/orders/${direct}`, undefined, marketing)).status, 404);
  });

  await t.test('exports, analytics, reports and the audit trail never carry it', async () => {
    const paths = ['/api/admin/export/orders.csv', '/api/admin/export/menu.csv', '/api/admin/export/leads.csv', '/api/admin/export/stats.csv', '/api/audit'];
    for (const a of ['sales', 'customers', 'btl', 'inventory']) paths.push(`/api/admin/analytics/${a}`, `/api/admin/analytics/${a}?format=csv`);
    for (const p of paths) {
      const r = await send(p, undefined, staff.sysmaster);
      assert.equal(r.status, 200, p);
      assert.ok(!(await r.text()).includes(SECRET), p);
    }
    const brief = await send('/api/ai/admin/brief', {}, staff.sysmaster);
    assert.equal(brief.status, 200);
    assert.ok(!(await brief.text()).includes(SECRET));
  });

  await t.test('no panel section carries it, on screen or as a file', async () => {
    const { readFileSync } = await import('node:fs');
    const names = [...readFileSync('src/server/panel-routes.ts', 'utf8').matchAll(/section\(\s*(?:'[^']+'|\[[^\]]+\]),\s*'([a-z-]+)'/g)].map((m) => m[1]);
    assert.ok(names.length >= 4, names.join());
    for (const n of names) for (const q of ['', '?format=csv']) {
      const r = await send(`/api/admin/panel/${n}${q}`, undefined, staff.sysmaster);
      assert.equal(r.status, 200, n);
      assert.ok(!(await r.text()).includes(SECRET), n);
    }
  });

  await t.test('rituals with mochis declare tree nuts; menus already stored are fixed once', async () => {
    const seed = getMenuItems();
    for (const id of MOCHI_RITUALS) assert.ok(seed.find((m) => m.id === id)!.allergens.includes('tree nuts'), id);
    // A menu stored before the change
    for (const id of MOCHI_RITUALS) await store.menuItems.update(id, { allergens: ['gluten'] });
    await store.sql(`DELETE FROM system_meta WHERE key = 'migration_mochi_ritual_nuts'`);
    await markMochiRitualNuts(store);
    for (const id of MOCHI_RITUALS) assert.deepEqual((await store.menuItems.get(id))!.allergens, ['gluten', 'tree nuts']);
    assert.match(await (await send('/api/audit', undefined, staff.sysmaster)).text(), /menu\.allergens/);
    // The kitchen says they carry none: the mark does not come back by itself
    await store.menuItems.update(MOCHI_RITUALS[0], { allergens: ['gluten'] });
    await markMochiRitualNuts(store);
    assert.deepEqual((await store.menuItems.get(MOCHI_RITUALS[0]))!.allergens, ['gluten']);
  });
});
