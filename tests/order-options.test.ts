// The choices of each dish (heat, protein, size, classic or tempura, fillings) and the customer's note reach everyone
// who needs them: the kitchen, the till, the deliveries board, the customer and the invoice.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { AddressInfo } from 'node:net';
import { describeOptions, optionsText, resolveModifiers } from '../src/lib/modifiers';
import { invoiceLinesFor } from '../src/lib/pos';
import { getMenuItems } from '../src/lib/data/seed-data';

process.env.PGLITE_DIR = 'memory';
process.env.SEED_PROFILE = 'kaonashi';
process.env.INVOICING_PROVIDER = 'manual';
for (const k of ['DATABASE_URL', 'ENV_MASTER_SEED', 'DEMO_STAFF_PASSWORD', 'VERCEL', 'CRON_SECRET']) delete process.env[k];

const KAONASHI_MENU = getMenuItems();
const dish = (id: string) => KAONASHI_MENU.find((m) => m.id === id)!;
const text = (id: string, mods: string[], locale?: 'es' | 'en' | 'ja') => optionsText(resolveModifiers(dish(id), mods), locale);

test('every choice is read with its group', () => {
  assert.equal(text('ramen_kodama', ['spice_high', 'protein_beef']).split(' · ').sort().join(' · '), 'Picante del caldo: Alto · Proteína: Res');
  assert.equal(text('dish_calcifer_maki', ['style_tempura']), 'Preparación: Tempura');
  assert.equal(text('dish_alitas_howl', ['portion_16']), `Porción: ${dish('dish_alitas_howl').modifiers!.find((m) => m.id === 'portion_16')!.name}`);
  assert.equal(text('dish_mochis', ['filling_blackberry', 'filling_passion']), 'Rellenos: Cheesecake de mora, Maracuyá y mango con queso crema');
  assert.equal(text('dish_mochis', ['filling_blackberry'], 'ja'), '餡: Cheesecake de mora');
});

test('every group of the menu gives a label, in the three languages', () => {
  for (const m of KAONASHI_MENU) {
    for (const locale of ['es', 'en', 'ja'] as const) {
      const read = describeOptions(resolveModifiers(m, []), locale);
      assert.equal(read.length, (m.modifierGroups || []).filter((g) => g.min > 0).length, m.id);
      assert.ok(read.every((o) => o.label && o.value), m.id);
    }
  }
});

test('orders placed before this change still show the name of the choice', () => {
  assert.equal(optionsText([{ id: 'spice_low', name: 'Bajo', priceMinor: 0 }, { id: 'protein_pork', name: 'Cerdo', priceMinor: 0 }]), 'Bajo · Cerdo');
  assert.equal(optionsText(undefined), '');
});

test('the invoice names the choices and its total does not change', () => {
  const items = [{ name: 'Mochis (4 u)', priceMinor: 22900, qty: 1, discountMinor: 0, selectedModifiers: resolveModifiers(dish('dish_mochis'), ['filling_arequipe']) }, { name: 'Agua', priceMinor: 3000, qty: 1, discountMinor: 0 }] as any;
  const lines = invoiceLinesFor({ orderNumber: 'KNS-1', items, deliveryFeeMinor: 0, discountMinor: 0, totalMinor: 25900, serviceChargeMinor: 0, tipMinor: 0 }, 25900, 0, true);
  assert.deepEqual(lines.map((l) => l.description), ['Mochis (4 u) (Rellenos: Arequipe con queso crema)', 'Agua']);
  assert.equal(lines.reduce((s, l) => s + l.totalMinor, 0), 25900);
});

test('options and note travel from the order to every screen', { timeout: 120000 }, async (t) => {
  const { getStore } = await import('../src/server/store');
  const { createApp } = await import('../src/server/app');
  await getStore();
  const app = await createApp();
  const server = app.listen(0);
  t.after(() => server.close());
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const call = async (path: string, json?: unknown, cookie = '', ip = '10.8.0.1') => {
    const r = await fetch(base + path, { method: json === undefined ? 'GET' : 'POST', headers: { 'content-type': 'application/json', 'x-forwarded-for': ip, cookie }, body: json === undefined ? undefined : JSON.stringify(json) });
    return { status: r.status, body: (await r.json().catch(() => null)) as any, cookie: (r.headers.getSetCookie?.() || []).map((c) => c.split(';')[0]).join('; ') };
  };
  const login = async (username: string, password: string, ip: string) => {
    const r = await call('/api/auth/staff-login', { username, password }, '', ip);
    assert.equal(r.status, 200);
    return r.cookie;
  };
  const kitchen = await login('itamae_lead', 'ItamaeKitchen2026!', '10.8.0.2');
  const reception = await login('reception_lead', 'HostReception2026!', '10.8.0.3');

  const items = [
    { menuItemId: 'ramen_kodama', qty: 2, selectedModifiers: [{ id: 'spice_high' }, { id: 'protein_chicken' }] },
    { menuItemId: 'dish_mochis', qty: 1, selectedModifiers: [{ id: 'filling_blackberry' }, { id: 'filling_arequipe' }] },
  ];
  const note = 'Sin cebolla.\n<b>Alergia</b> al maní';
  const guestInfo = { name: 'Prueba', phone: '3001234567' };
  const web = await call('/api/orders', { items, type: 'takeaway', guestInfo, paymentMethod: 'cash', customerNote: `  ${note}  ` });
  assert.equal(web.status, 200, JSON.stringify(web.body));
  const { id, token } = web.body.order;
  const check = (o: any) => {
    assert.match(optionsText(o.items[0].selectedModifiers), /Picante del caldo: Alto/);
    assert.match(optionsText(o.items[0].selectedModifiers), /Proteína: Pollo/);
    assert.equal(optionsText(o.items[1].selectedModifiers), 'Rellenos: Cheesecake de mora, Arequipe con queso crema');
    assert.equal(o.customerNote, note);
  };

  await t.test('kitchen queue, till and customer tracking', async () => {
    check((await call('/api/orders', undefined, kitchen)).body.orders.find((o: any) => o.id === id));
    check((await call(`/api/pos/orders/${id}`, undefined, reception)).body.order);
    check((await call(`/api/orders/${id}?t=${token}`)).body.order);
  });

  await t.test('a manual order carries the note too', async () => {
    const r = await call('/api/admin/orders/manual', { channel: 'telefono', items, type: 'takeaway', guestInfo, paymentMethod: 'cash', customerNote: note }, reception);
    assert.equal(r.status, 200, JSON.stringify(r.body));
    check(r.body.order);
  });

  await t.test('limits: a long note is refused, an empty one is not stored', async () => {
    assert.equal((await call('/api/orders', { items, type: 'takeaway', guestInfo, paymentMethod: 'cash', customerNote: 'x'.repeat(301) })).status, 400);
    const r = await call('/api/orders', { items, type: 'takeaway', guestInfo, paymentMethod: 'cash', customerNote: '   ' });
    assert.equal(r.status, 200);
    assert.equal(r.body.order.customerNote, undefined);
  });

  await t.test('the kitchen pieces print the choices and escape the note', async () => {
    const { AppProvider } = await import('../src/context/AppContext');
    const { NotaCliente, OpcionesPlato } = await import('../src/components/OpcionesPlato');
    const html = renderToStaticMarkup(h(AppProvider, null, h(OpcionesPlato, { mods: web.body.order.items[0].selectedModifiers }), h(NotaCliente, { nota: note })));
    assert.match(html, /Alto<\/strong>/);
    assert.match(html, /Pollo<\/strong>/);
    assert.match(html, /Sin cebolla/);
    assert.ok(!html.includes('<b>'));
  });
});
