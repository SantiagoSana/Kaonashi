// Phase 6 (payroll) against the real API: only the admin role, values that must be confirmed before approving,
// recalculation after changes, audited reopening, payment and bank list without full account numbers, transmission
// and adjustment through the provider adapter, the parallel trial, termination drafts, and each employee seeing only
// their own payslip.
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
    const buf = Buffer.from(await r.arrayBuffer());
    let body: any = buf.toString('utf8');
    try {
      body = JSON.parse(body);
    } catch {}
    return { status: r.status, body, buf, headers: r.headers };
  }
}

test('phase 6: payroll', { timeout: 120000 }, async (t) => {
  const { getStore } = await import('../src/server/store');
  const { createApp } = await import('../src/server/app');
  const { defaultPayrollParameters } = await import('../src/lib/payroll');
  const { localToUtc } = await import('../src/lib/labor');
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
  const sys = await login('kaonashi_sysmaster', 'KaonashiMaster2026!', '10.6.0.2');
  const ops = await login('ops_lead', 'OpsLogistics2026!', '10.6.0.3');
  const kitchen = await login('itamae_lead', 'ItamaeKitchen2026!', '10.6.0.4');

  const hire = async (name: string, salaryMinor: number, account: string, pay: 'nequi' | 'cash') => {
    const r = await sys.call('/api/admin/staff', { name, position: 'Cocina', contractType: 'informal', startDate: '2026-01-01' });
    const id = r.body.employee.id as string;
    assert.equal((await sys.call(`/api/admin/staff/${id}/sensitive`, { docType: 'CC', docNumber: `10${account}`, payKind: 'monthly', salaryMinor, arlRiskLevel: 1, ...(pay === 'nequi' ? { accountType: 'nequi', accountNumber: account } : {}), eps: 'Sanitas' }, 'PUT')).status, 200);
    return id;
  };
  const ana = await hire('Ana María Gómez', 1_750_905, '1234567890', 'nequi');
  const beto = await hire('Beto Ruiz', 2_000_000, '9876543210', 'cash');
  assert.equal((await sys.call(`/api/admin/staff/${ana}/pin`, { pin: '2468' })).status, 200);
  assert.equal((await sys.call(`/api/admin/staff/${beto}/pin`, { pin: '1357' })).status, 200);

  // Night work on Tuesday 3 November 2026: 17:00–23:00 (2 h day, 4 h night from 19:00).
  const ts = new Date().toISOString();
  await store.timeEntries.create({ restaurantId: 'kaonashi', id: 'tme_night', employeeId: ana, clockIn: new Date(localToUtc('2026-11-03', '17:00')).toISOString(), clockOut: new Date(localToUtc('2026-11-03', '23:00')).toISOString(), source: 'manual', kioskId: null, corrections: [], createdAt: ts, updatedAt: ts } as any);

  let periodId = '';
  await t.test('only the admin role: operations and kitchen get 403', async () => {
    assert.equal((await ops.call('/api/admin/payroll/periods')).status, 403);
    assert.equal((await kitchen.call('/api/admin/payroll/periods')).status, 403);
    assert.equal((await ops.call(`/api/admin/staff/${ana}/portal-code`, {})).status, 403);
    const r = await sys.call('/api/admin/payroll/periods', { kind: 'biweekly', date: '2026-11-07' });
    assert.equal(r.status, 200);
    periodId = r.body.period.id;
    assert.equal(r.body.period.start, '2026-11-01');
    assert.equal(r.body.period.end, '2026-11-15');
    assert.equal((await sys.call('/api/admin/payroll/periods', { kind: 'monthly', date: '2026-11-20' })).status, 409, 'overlapping period');
  });

  await t.test('nothing is approved until the accountant types the minimum wage and the transport allowance', async () => {
    let r = await sys.call(`/api/admin/payroll/periods/${periodId}/calculate`, {});
    assert.equal(r.status, 200);
    assert.ok(r.body.missing.includes('minWageMonthlyMinor'));
    r = await sys.call(`/api/admin/payroll/periods/${periodId}/approve`, {});
    assert.equal(r.status, 409);
    assert.equal(r.body.error, 'MISSING_VALUES');
    const values = { ...defaultPayrollParameters()[1].values, minWageMonthlyMinor: 1_750_905, transportAllowanceMonthlyMinor: 249_095, employerExonerated: false };
    assert.equal((await sys.call('/api/admin/payroll/params', { validFrom: '2026-07-15', values, source: 'Contador, prueba' })).status, 409, 'rows are never edited');
    assert.equal((await ops.call('/api/admin/payroll/params', { validFrom: '2026-11-01', values, source: 'Contador, prueba' })).status, 403);
    assert.equal((await sys.call('/api/admin/payroll/params', { validFrom: '2026-11-01', values, source: 'Contador, prueba' })).status, 200);
    r = await sys.call(`/api/admin/payroll/periods/${periodId}/calculate`, {});
    assert.deepEqual(r.body.missing, []);
    const anaR = r.body.period.results.find((x: any) => x.employeeId === ana);
    const night = anaR.lines.find((l: any) => l.code === 'NIGHT');
    assert.equal(night.amountMinor, Math.round((1_750_905 / 210) * 4 * 0.35), 'night surcharge with the values of the day');
    assert.equal(r.body.period.paramsUsed.payroll.validFrom, '2026-11-01', 'the calculation keeps the values it used');
    assert.ok(r.body.period.paramsUsed.labor.length >= 1);
  });

  await t.test('a change after calculating needs a recalculation; after approval it needs reopening with a reason', async () => {
    assert.equal((await sys.call(`/api/admin/payroll/periods/${periodId}/novelties`, { employeeId: beto, kind: 'bonus', amountMinor: 50_000, salary: false, support: 'Acta 12' })).status, 200);
    assert.equal((await sys.call(`/api/admin/payroll/periods/${periodId}/novelties`, { employeeId: beto, kind: 'sick_leave', support: 'x' })).status, 400, 'days and support required');
    let r = await sys.call(`/api/admin/payroll/periods/${periodId}/approve`, {});
    assert.equal(r.body.error, 'RECALCULATE');
    await sys.call(`/api/admin/payroll/periods/${periodId}/calculate`, {});
    assert.equal((await ops.call(`/api/admin/payroll/periods/${periodId}/approve`, {})).status, 403);
    r = await sys.call(`/api/admin/payroll/periods/${periodId}/approve`, {});
    assert.equal(r.status, 200);
    assert.equal(r.body.period.status, 'approved');
    assert.equal((await sys.call(`/api/admin/payroll/periods/${periodId}/novelties`, { employeeId: beto, kind: 'deduction', amountMinor: 10_000, support: 'Autorización firmada' })).status, 409, 'locked after approval');
    assert.equal((await sys.call(`/api/admin/payroll/periods/${periodId}/reopen`, {})).status, 400);
    r = await sys.call(`/api/admin/payroll/periods/${periodId}/reopen`, { reason: 'Faltó un descuento autorizado' });
    assert.equal(r.body.period.status, 'open');
    const rows = await store.sql(`SELECT details FROM audit_log WHERE action = 'payroll.reopen' AND resource = $1`, [periodId]);
    assert.equal(rows.length, 1);
    assert.equal((await sys.call(`/api/admin/payroll/periods/${periodId}/novelties`, { employeeId: beto, kind: 'deduction', amountMinor: 10_000, support: 'Autorización firmada' })).status, 200);
    await sys.call(`/api/admin/payroll/periods/${periodId}/calculate`, {});
    assert.equal((await sys.call(`/api/admin/payroll/periods/${periodId}/approve`, {})).status, 200);
  });

  await t.test('payment, bank list without full accounts, PILA summary, transmission and adjustment', async () => {
    assert.equal((await sys.call(`/api/admin/payroll/periods/${periodId}/transmit`, {})).body.error, 'NOT_PAID');
    let r = await sys.call(`/api/admin/payroll/periods/${periodId}/pay`, { date: '2026-11-15', method: 'mixed', reference: 'Quincena 15-nov' });
    assert.equal(r.body.period.status, 'paid');
    r = await sys.call(`/api/admin/payroll/periods/${periodId}/bank.csv`);
    assert.equal(r.status, 200);
    assert.ok(r.body.includes('••••7890'));
    assert.ok(!r.body.includes('1234567890'), 'no full account number');
    const lines = r.body.split(/\r?\n/);
    assert.ok(lines[0].includes('Forma de pago') && lines[0].includes('Firma de recibido'));
    assert.ok(lines.some((l: string) => l.startsWith('Ana María Gómez,Nequi,') && l.includes('••••7890')), 'Ana by Nequi');
    assert.ok(lines.some((l: string) => l.startsWith('Beto Ruiz,Efectivo,')), 'Beto in cash');
    r = await sys.call(`/api/admin/payroll/periods/${periodId}/pila.csv`);
    assert.ok(r.body.includes('IBC') && !r.body.includes('101234567890'));
    r = await sys.call(`/api/admin/payroll/periods/${periodId}/transmit`, {});
    assert.equal(r.status, 200);
    assert.equal(r.body.period.status, 'transmitted');
    assert.match(r.body.period.provider.externalId, /^SIM-NE-/);
    await sys.call(`/api/admin/payroll/periods/${periodId}/reopen`, { reason: 'Nota de ajuste por bonificación' });
    await sys.call(`/api/admin/payroll/periods/${periodId}/calculate`, {});
    await sys.call(`/api/admin/payroll/periods/${periodId}/approve`, {});
    r = await sys.call(`/api/admin/payroll/periods/${periodId}/transmit`, {});
    assert.equal(r.body.period.status, 'transmitted');
    assert.equal(r.body.period.provider.adjustments.length, 1);
    assert.match(r.body.period.provider.adjustments[0].externalId, /^SIM-NA-/);
  });

  await t.test('parallel trial: official only after two periods with no unexplained differences', async () => {
    const p = (await sys.call(`/api/admin/payroll/periods/${periodId}`)).body;
    assert.equal(p.settings.mode, 'parallel');
    for (const id of [ana, beto]) {
      const res = p.period.results.find((x: any) => x.employeeId === id);
      const values: Record<string, number> = {};
      for (const l of res.lines.filter((x: any) => x.group === 'earning' || x.group === 'deduction')) values[l.code] = (values[l.code] || 0) + l.amountMinor;
      values.NET = res.totals.netMinor + (id === ana ? 1 : 0); // the accountant rounded Ana's net differently
      const r = await sys.call(`/api/admin/payroll/periods/${periodId}/parallel`, { employeeId: id, values }, 'PUT');
      assert.equal(r.status, 200);
    }
    let cmp = (await sys.call(`/api/admin/payroll/periods/${periodId}`)).body.compare;
    assert.equal(cmp.allClear, false);
    cmp = (await sys.call(`/api/admin/payroll/periods/${periodId}/parallel-note`, { key: `${ana}:NET`, note: 'Redondeo del contador al peso' }, 'PUT')).body.compare;
    assert.equal(cmp.allClear, true);
    const r = await sys.call('/api/admin/payroll/settings', { mode: 'official' });
    assert.equal(r.status, 409);
    assert.equal(r.body.clearPeriods, 1);
  });

  await t.test('termination draft for the accountant', async () => {
    const r = await sys.call('/api/admin/payroll/terminations', { employeeId: beto, endDate: '2026-11-30', reason: 'resignation', paidThrough: '2026-11-15', vacationDaysTaken: 0 });
    assert.equal(r.status, 200);
    assert.ok(r.body.draft.result.notes[0].includes('Borrador'));
    assert.ok(r.body.draft.result.lines.some((l: any) => l.code === 'CESANTIAS'));
    assert.ok(!r.body.draft.result.lines.some((l: any) => l.code === 'INDEMNITY'));
  });

  await t.test('each employee sees only their own payslip', async () => {
    const codeA = (await sys.call(`/api/admin/staff/${ana}/portal-code`, {})).body.code as string;
    const codeB = (await sys.call(`/api/admin/staff/${beto}/portal-code`, {})).body.code as string;
    const a = new Client(base, '10.6.1.1');
    const b = new Client(base, '10.6.1.2');
    assert.equal((await a.call('/api/me')).status, 401);
    assert.equal((await a.call('/api/me/login', { code: codeA, pin: '1357' })).status, 401, "Beto's PIN does not open Ana's code");
    assert.equal((await a.call('/api/me/login', { code: codeA, pin: '2468' })).status, 200);
    assert.equal((await b.call('/api/me/login', { code: codeB.toLowerCase().replace('-', ' '), pin: '1357' })).status, 200, 'code is forgiving with case and separators');
    const period = (await sys.call(`/api/admin/payroll/periods/${periodId}`)).body.period;
    const net = (id: string) => period.results.find((x: any) => x.employeeId === id).totals.netMinor;
    const meA = (await a.call('/api/me')).body;
    const meB = (await b.call('/api/me')).body;
    assert.equal(meA.name, 'Ana María Gómez');
    assert.deepEqual(meA.payslips.map((x: any) => x.netMinor), [net(ana)]);
    assert.deepEqual(meB.payslips.map((x: any) => x.netMinor), [net(beto)]);
    const pdf = await a.call(`/api/me/payslips/${periodId}.pdf`);
    assert.equal(pdf.status, 200);
    assert.equal(pdf.headers.get('content-type'), 'application/pdf');
    assert.equal(pdf.buf.subarray(0, 4).toString(), '%PDF');
    // The employee session opens nothing in the admin area, and a cookie with someone else's id does not verify.
    assert.equal((await a.call(`/api/admin/payroll/periods/${periodId}/payslips/${beto}.pdf`)).status, 401);
    const name = Object.keys(a.cookies).find((k) => k.endsWith('kns_employee'))!;
    const [, exp, mac] = decodeURIComponent(a.cookies[name]).split('.');
    const forged = new Client(base, '10.6.1.3');
    forged.cookies[name] = encodeURIComponent(`${beto}.${exp}.${mac}`);
    assert.equal((await forged.call('/api/me')).status, 401);
    // A new code ends the old sessions.
    await sys.call(`/api/admin/staff/${ana}/portal-code`, {});
    assert.equal((await a.call('/api/me')).status, 401);
  });
});
