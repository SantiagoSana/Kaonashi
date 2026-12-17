// KAONASHI — read-only check of a live deployment, safe to run against production.
//
//   APP_BASE_URL=https://... npm run verify:lectura
//   APP_BASE_URL=https://... npm run verify:lectura -- --produccion   (also expects the real, non-demo setup)
//
// It only sends anonymous GET requests: no login, no cookies, no QR scans (a scan writes a rate-limit row),
// no orders, leads, coupons or campaigns. Anonymous GETs to the API write nothing to the database
// (requirePerm answers 401 before touching the store; access.denied is only audited for signed-in staff).
// The full BTL loop, which creates data, stays in `npm run verify` on a throw-away database.
import assert from 'node:assert/strict';

const BASE = (process.env.APP_BASE_URL || '').replace(/\/$/, '');
const PRODUCCION = process.argv.includes('--produccion');

if (!BASE) {
  console.error('APP_BASE_URL is required, e.g. APP_BASE_URL=https://kaonashi.vercel.app npm run verify:lectura');
  process.exit(2);
}

/** The only way this script talks to the server: anonymous GET, no cookies, no redirects followed. */
async function get(path: string) {
  return fetch(BASE + path, {
    method: 'GET',
    redirect: 'manual',
    headers: { accept: path.startsWith('/api/') ? 'application/json' : 'text/html', 'user-agent': 'kaonashi-verify-readonly' },
  });
}

let passed = 0;
const failures: string[] = [];
async function check(name: string, fn: () => Promise<void>) {
  try {
    await fn();
    passed++;
    console.log(`  ✓ ${name}`);
  } catch (err: any) {
    failures.push(name);
    console.log(`  ✗ ${name}\n      ${String(err?.message || err).split('\n')[0]}`);
  }
}

async function main() {
  console.log(`Read-only verification against ${BASE}${PRODUCCION ? ' (production expectations)' : ''}\n`);

  console.log('Service');
  await check('/api/health answers ok and tells anonymous callers nothing else', async () => {
    const res = await get('/api/health');
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { ok: true });
  });
  await check('/api/config is readable', async () => {
    const res = await get('/api/config');
    assert.equal(res.status, 200);
    const c = await res.json();
    assert.equal(typeof c.demoMode, 'boolean');
    if (PRODUCCION) {
      assert.equal(c.demoMode, false, 'DEMO_MODE must be false in production');
      assert.equal(c.ephemeral, false, 'production must use a persistent database');
      assert.equal(c.emailSimulated, false, 'production must send real sign-in e-mails');
    }
  });
  await check('/api/auth/session has no session for an anonymous caller', async () => {
    const res = await get('/api/auth/session');
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { session: null });
  });

  console.log('Menu');
  await check('/api/menu lists dishes with valid prices and no internal costs', async () => {
    const res = await get('/api/menu');
    assert.equal(res.status, 200);
    const { items, inventory } = await res.json();
    assert.ok(Array.isArray(items) && items.length >= 20, `expected the full menu, got ${items?.length ?? 0} dishes`);
    for (const i of items) {
      assert.ok(Number.isInteger(i.price) && i.price > 0, `${i.id}: invalid price ${i.price}`);
      assert.ok(i.names?.es, `${i.id}: missing Spanish name`);
      assert.equal('cost' in i, false, `${i.id}: the dish cost is visible to anonymous callers`);
    }
    assert.deepEqual(inventory, [], 'inventory must not be visible to anonymous callers');
    if (PRODUCCION) {
      const viejos = items.filter((i: any) => /omakase|wagyu/i.test(`${i.id} ${i.names?.es}`));
      assert.equal(viejos.length, 0, `old demo dishes still on the menu: ${viejos.map((i: any) => i.id).join(', ')}`);
    }
  });
  await check('/api/restaurant/status says whether the kitchen is open', async () => {
    const res = await get('/api/restaurant/status');
    assert.equal(res.status, 200);
    const s = await res.json();
    assert.equal(typeof s.kitchenOpen, 'boolean');
  });
  await check('/api/campaigns shows anonymous callers only public fields', async () => {
    const res = await get('/api/campaigns');
    assert.equal(res.status, 200);
    const c = await res.json();
    for (const k of c.campaigns || []) {
      assert.equal('budgetMinor' in k, false, `campaign ${k.id}: budget visible to anonymous callers`);
      assert.equal(k.status, 'active');
    }
    assert.equal('qrCodes' in c, false, 'QR codes visible to anonymous callers');
  });

  console.log('Staff data is closed to anonymous callers');
  const cerradas = [
    '/api/orders', '/api/reservations', '/api/audit', '/api/admin/settings', '/api/admin/inventory',
    '/api/admin/analytics/sales', '/api/admin/analytics/customers', '/api/admin/analytics/btl',
    '/api/admin/export/orders.csv', '/api/admin/export/leads.csv', '/api/admin/invoices', '/api/pos/orders',
  ];
  for (const path of cerradas) {
    await check(`${path} → 401`, async () => {
      const res = await get(path);
      assert.equal(res.status, 401, `got ${res.status}`);
    });
  }
  await check('/api/account (customers) → 401', async () => {
    assert.equal((await get('/api/account')).status, 401);
  });
  await check('an unknown API path → 404 JSON', async () => {
    const res = await get('/api/no-existe-verificacion');
    assert.equal(res.status, 404);
    assert.deepEqual(await res.json(), { error: 'NOT_FOUND' });
  });

  console.log('Pages and headers');
  for (const path of ['/', '/menu', '/reservations', '/account/login', '/legal/privacy', '/legal/terms']) {
    await check(`${path} serves the app`, async () => {
      const res = await get(path);
      assert.equal(res.status, 200, `got ${res.status}`);
      assert.match(res.headers.get('content-type') || '', /text\/html/);
      assert.match(await res.text(), /<div id="root">/);
    });
  }
  // Local dev servers do not add the CSP or HSTS: those come from scripts/build-vercel.mjs on a deployment.
  if (BASE.startsWith('https://')) await check('security headers on the HTML', async () => {
    const res = await get('/');
    const h = res.headers;
    assert.ok(h.get('content-security-policy'), 'missing Content-Security-Policy');
    assert.equal(h.get('x-content-type-options'), 'nosniff');
    assert.match(h.get('cache-control') || '', /no-cache|no-store/, 'the HTML must not be cached as public');
    assert.ok(h.get('strict-transport-security'), 'missing Strict-Transport-Security');
  });
  await check('security headers on the API', async () => {
    const h = (await get('/api/health')).headers;
    assert.equal(h.get('x-content-type-options'), 'nosniff');
    assert.equal(h.get('x-frame-options'), 'DENY');
    assert.match(h.get('cache-control') || '', /no-store/);
  });

  console.log(`\n${passed} passed, ${failures.length} failed`);
  if (failures.length) {
    console.log('READ-ONLY VERIFICATION FAILED');
    process.exit(1);
  }
  console.log('READ-ONLY VERIFICATION PASSED (nothing was written)');
}

main().catch((err) => {
  console.error('Read-only verification could not run:', err?.message || err);
  process.exit(1);
});
