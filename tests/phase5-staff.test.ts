// Phase 5 (staff, shifts and attendance) against the real API: roles, encrypted sensitive data, PIN clock with
// lockout, rotating QR, schedule warnings, swaps confirmed by both colleagues, audited corrections, hour
// classification with the parameters table, holidays, Ley 1581 erasure and tenant isolation.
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
    return { status: r.status, body, headers: r.headers };
  }
}

test('phase 5: staff, shifts and attendance', { timeout: 120000 }, async (t) => {
  const { getStore } = await import('../src/server/store');
  const { createApp } = await import('../src/server/app');
  const { localParts, addDaysIso, mondayOf, localToUtc } = await import('../src/lib/labor');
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
  const sys = await login('kaonashi_sysmaster', 'KaonashiMaster2026!', '10.5.0.2');
  const ops = await login('ops_lead', 'OpsLogistics2026!', '10.5.0.3');
  const kitchen = await login('itamae_lead', 'ItamaeKitchen2026!', '10.5.0.4');
  const reception = await login('reception_lead', 'HostReception2026!', '10.5.0.5');
  const today = localParts(Date.now()).date;
  const nextMonday = addDaysIso(mondayOf(today), 7);

  const hire = async (name: string, c = ops) => {
    const r = await c.call('/api/admin/staff', { name, position: 'Cocina', contractType: 'informal', startDate: '2026-01-15' });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    return r.body.employee.id as string;
  };
  const ana = await hire('Ana María Gómez');
  const beto = await hire('Beto Ruiz');
  const caro = await hire('Carolina Pérez');

  await t.test('roles: reception has no access; kitchen schedules but does not hire; only admin sees sensitive data', async () => {
    assert.equal((await reception.call('/api/admin/staff')).status, 403);
    assert.equal((await kitchen.call('/api/admin/staff')).status, 200);
    assert.equal((await kitchen.call('/api/admin/staff', { name: 'X Y', position: 'P', contractType: 'informal', startDate: '2026-01-01' })).status, 403);
    assert.equal((await ops.call(`/api/admin/staff/${ana}/sensitive`)).status, 403);
    assert.equal((await kitchen.call('/api/admin/attendance')).status, 403);
    assert.equal((await ops.call('/api/admin/labor/params', { validFrom: '2030-01-01', values: {}, source: 'x' })).status, 403);
    assert.equal((await new Client(base, '10.5.9.9').call('/api/admin/staff')).status, 401);
  });

  await t.test('sensitive data is encrypted at rest, masked on screens and its reading is audited', async () => {
    const put = await sys.call(`/api/admin/staff/${ana}/sensitive`, { docType: 'CC', docNumber: '1012345678', payKind: 'monthly', salaryMinor: 1_750_905, eps: 'Sura', arl: 'Positiva', arlRiskLevel: 1, bank: 'Bancolombia', accountType: 'savings', accountNumber: '23456789012' }, 'PUT');
    assert.equal(put.status, 200, JSON.stringify(put.body));
    assert.equal(put.body.employee.doc, '••••5678');
    assert.equal(put.body.employee.account, '••••9012');
    const raw = JSON.stringify((await store.sql(`SELECT data FROM docs WHERE collection = 'employees' AND id = $1`, [ana]))[0]);
    for (const secret of ['1012345678', '23456789012', 'Sura', '1750905']) assert.ok(!raw.includes(secret), `${secret} stored in clear`);
    const list = (await ops.call('/api/admin/staff')).body.employees.find((e: any) => e.id === ana);
    assert.equal(list.doc, '••••5678');
    assert.ok(!('sensitive' in list) && !('pinHash' in list));
    const read = await sys.call(`/api/admin/staff/${ana}/sensitive`);
    assert.equal(read.body.sensitive.docNumber, '1012345678');
    assert.equal(read.headers.get('cache-control'), 'no-store');
    const auditRows = await store.sql(`SELECT action, details, before, after FROM audit_log WHERE resource = $1`, [ana]);
    assert.ok(auditRows.some((r: any) => r.action === 'staff.sensitive_read'));
    assert.ok(!JSON.stringify(auditRows).includes('1012345678'), 'the audit never holds the values');
  });

  let anaPin = '';
  const kiosk = new Client(base, '10.5.1.1');
  await t.test('the clock works only on a registered device, with the PIN, and locks after five wrong PINs', async () => {
    const pin = await ops.call(`/api/admin/staff/${ana}/pin`, {});
    assert.match(pin.body.pin, /^\d{4}$/, 'a generated PIN is shown once');
    anaPin = pin.body.pin;
    assert.equal((await ops.call(`/api/admin/staff/${beto}/pin`, { pin: '2468' })).body.pin, undefined);
    assert.equal((await ops.call(`/api/admin/staff/${caro}/pin`, { pin: '1357' })).status, 200);
    assert.equal((await kiosk.call('/api/kiosk/punch', { employeeId: ana, pin: anaPin })).status, 401, 'not a registered device');
    // The admin registers the tablet: the cookie stays on that device.
    const reg = await ops.call('/api/admin/attendance/kiosks', { name: 'Tablet de la entrada' });
    assert.equal(reg.status, 200);
    kiosk.cookies = { ...ops.cookies };
    const state = await kiosk.call('/api/kiosk/state');
    assert.equal(state.status, 200);
    assert.ok(state.body.employees.some((e: any) => e.label === 'Ana María G.'), 'only first names and an initial on the shared screen');
    const wrong = anaPin === '0000' ? '1111' : '0000';
    assert.equal((await kiosk.call('/api/kiosk/punch', { employeeId: ana, pin: wrong })).body.error, 'INVALID_PIN');
    const inn = await kiosk.call('/api/kiosk/punch', { employeeId: ana, pin: anaPin });
    assert.equal(inn.body.action, 'in');
    assert.equal((await kiosk.call('/api/kiosk/punch', { employeeId: ana, pin: anaPin })).body.repeated, true, 'a double tap does not clock out');
    // Caro: five wrong PINs, then even the right one waits.
    for (let i = 0; i < 5; i++) await kiosk.call('/api/kiosk/punch', { employeeId: caro, pin: '9999' });
    const locked = await kiosk.call('/api/kiosk/punch', { employeeId: caro, pin: '1357' });
    assert.equal(locked.status, 429);
    assert.ok(Number(locked.headers.get('retry-after')) > 0);
    // Eight hours later (moved back in the database), the same PIN clocks out.
    const open = (await store.timeEntries.findOne({ restaurantId: 'kaonashi', employeeId: ana, clockOut: null }))!;
    await store.timeEntries.update(open.id, { clockIn: new Date(Date.now() - 8 * 3600_000).toISOString() });
    const out = await kiosk.call('/api/kiosk/punch', { employeeId: ana, pin: anaPin });
    assert.equal(out.body.action, 'out');
  });

  await t.test('the phone flow needs the QR showing now on the restaurant screen', async () => {
    const state = (await kiosk.call('/api/kiosk/state')).body;
    const q = new URL(state.qr.path, base).searchParams;
    const phone = new Client(base, '10.5.2.2');
    assert.equal((await phone.call(`/api/attendance/qr?k=${q.get('k')}&c=${q.get('c')}`)).status, 200);
    assert.equal((await phone.call(`/api/attendance/qr?k=${q.get('k')}&c=AAAAAAAAAAAAAAAAAAAAAA`)).status, 410);
    const r = await phone.call('/api/attendance/qr-punch', { k: q.get('k'), c: q.get('c'), employeeId: beto, pin: '2468' });
    assert.equal(r.body.action, 'in', JSON.stringify(r.body));
    const e = (await store.timeEntries.findOne({ restaurantId: 'kaonashi', employeeId: beto, clockOut: null }))!;
    assert.equal(e.source, 'qr');
  });

  await t.test('shifts: overlaps are refused; long days and long weeks are warned with the limits in force', async () => {
    const mk = (employeeId: string, date: string, start: string, end: string, c = kitchen) => c.call('/api/admin/shifts', { employeeId, date, start, end });
    const long = await mk(ana, nextMonday, '10:00', '22:00');
    assert.equal(long.status, 200, JSON.stringify(long.body));
    assert.ok(long.body.warnings.some((w: any) => w.kind === 'daily_over' && w.limitMinutes === 9 * 60));
    assert.equal((await mk(ana, nextMonday, '21:00', '23:00')).body.error, 'SHIFT_OVERLAP');
    let last: any;
    for (let d = 1; d <= 4; d++) last = await mk(ana, addDaysIso(nextMonday, d), '09:00', '18:00');
    assert.ok(last.body.warnings.some((w: any) => w.kind === 'weekly_over' && w.minutes === 48 * 60 && w.limitMinutes === 42 * 60));
    const night = await mk(beto, addDaysIso(nextMonday, 5), '22:00', '02:00');
    assert.equal(night.body.shift.minutes, 240, 'crosses midnight');
    const week = await kitchen.call(`/api/admin/shifts?from=${nextMonday}&to=${addDaysIso(nextMonday, 6)}`);
    assert.equal(week.body.shifts.length, 6);
    const copy = await kitchen.call('/api/admin/shifts/copy-week', { fromMonday: nextMonday, toMonday: addDaysIso(nextMonday, 7) });
    assert.deepEqual([copy.body.created, copy.body.skipped], [6, 0]);
    assert.equal((await reception.call('/api/admin/shifts', { employeeId: ana, date: nextMonday, start: '01:00', end: '02:00' })).status, 403);
  });

  await t.test('a swap asked at the clock needs both PINs and a manager; an overlap stops the approval', async () => {
    const mine = (await kiosk.call('/api/kiosk/my-shifts', { employeeId: ana, pin: anaPin })).body.shifts;
    const tue = mine.find((s: any) => s.date === addDaysIso(nextMonday, 1));
    assert.ok(tue);
    assert.equal((await kiosk.call('/api/kiosk/swap', { shiftId: tue.id, fromEmployeeId: ana, fromPin: anaPin, toEmployeeId: beto, toPin: '0000' })).body.who, 'to', 'the colleague must agree');
    const swap = await kiosk.call('/api/kiosk/swap', { shiftId: tue.id, fromEmployeeId: ana, fromPin: anaPin, toEmployeeId: beto, toPin: '2468', reason: 'Cita médica' });
    assert.equal(swap.body.swap.status, 'pending', JSON.stringify(swap.body));
    assert.equal((await kiosk.call('/api/kiosk/swap', { shiftId: tue.id, fromEmployeeId: ana, fromPin: anaPin, toEmployeeId: beto, toPin: '2468' })).body.error, 'SWAP_PENDING');
    const ok = await ops.call(`/api/admin/shift-swaps/${swap.body.swap.id}/decide`, { approve: true });
    assert.equal(ok.status, 200);
    assert.equal((await store.shifts.get(tue.id))!.employeeId, beto);
    assert.equal((await ops.call(`/api/admin/shift-swaps/${swap.body.swap.id}/decide`, { approve: true })).body.error, 'SWAP_DECIDED');
    // Beto already works Wednesday morning: Ana's Wednesday cannot go to him.
    const wed = addDaysIso(nextMonday, 2);
    await kitchen.call('/api/admin/shifts', { employeeId: beto, date: wed, start: '08:00', end: '12:00' });
    const wedShift = mine.find((s: any) => s.date === wed);
    const req2 = await ops.call('/api/admin/shift-swaps', { shiftId: wedShift.id, toEmployeeId: beto, reason: 'Pedido por WhatsApp' });
    assert.equal((await ops.call(`/api/admin/shift-swaps/${req2.body.swap.id}/decide`, { approve: true })).body.error, 'SWAP_OVERLAP');
  });

  await t.test('corrections need a reason and keep the before and after; manual records too', async () => {
    const e = (await store.timeEntries.findOne({ restaurantId: 'kaonashi', employeeId: beto, clockOut: null }))!;
    assert.equal((await ops.call(`/api/admin/attendance/${e.id}`, { clockOut: `${today}T00:01` }, 'PATCH')).body.error, 'REASON_REQUIRED');
    // Sunday 29 November 2026, 18:00–21:00: one hour of Sunday day work and two of Sunday night work.
    const fix = await ops.call(`/api/admin/attendance/${e.id}`, { clockIn: '2026-11-29T18:00', clockOut: '2026-11-29T21:00', reason: 'Olvidó marcar la salida' }, 'PATCH');
    assert.equal(fix.status, 200, JSON.stringify(fix.body));
    assert.equal(fix.body.entry.corrections.length, 1);
    assert.equal(fix.body.entry.corrections[0].before.clockOut, null);
    const manual = await ops.call('/api/admin/attendance', { employeeId: caro, clockIn: '2026-11-30T08:00', clockOut: '2026-11-30T19:30', reason: 'No tenía el PIN' });
    assert.equal(manual.status, 200);
    assert.equal(manual.body.entry.source, 'manual');
    assert.equal((await ops.call('/api/admin/attendance', { employeeId: caro, clockIn: '2026-11-30T08:00', clockOut: '2026-11-30T07:00', reason: 'Error de prueba' })).body.error, 'OUT_BEFORE_IN');
    const audits = await store.sql(`SELECT action FROM audit_log WHERE action IN ('attendance.correct', 'attendance.manual_entry')`);
    assert.equal(audits.length, 2);
  });

  await t.test('hours are classified with the parameters and holidays; the CSV is safe for Excel', async () => {
    const r = await ops.call('/api/admin/attendance?from=2026-11-29&to=2026-11-30');
    assert.equal(r.status, 200, JSON.stringify(r.body));
    const b = r.body.people.find((p: any) => p.employee.id === beto);
    assert.deepEqual([b.totals.holidayDay, b.totals.holidayNight], [60, 120]);
    const c = r.body.people.find((p: any) => p.employee.id === caro);
    assert.deepEqual([c.totals.ordinaryDay, c.totals.overtimeDay, c.totals.overtimeNight], [540, 120, 30]);
    await ops.call(`/api/admin/staff/${caro}`, { name: '=HYPERLINK("http://x")' }, 'PATCH');
    const csv = await ops.call('/api/admin/attendance/export.csv?from=2026-11-29&to=2026-11-30');
    assert.match(csv.headers.get('content-type') || '', /text\/csv/);
    assert.ok(String(csv.body).includes('Ordinarias diurnas'));
    assert.ok(String(csv.body).includes(`'=HYPERLINK`), 'formula neutralized');
  });

  await t.test('parameters live in a dated table; holidays come from the law and can be edited', async () => {
    const p = (await ops.call('/api/admin/labor/params')).body;
    assert.equal(p.current.maxWeeklyHours, 42);
    assert.equal(p.current.nightStart, '19:00');
    assert.ok(p.sets.every((s: any) => s.source.length > 10), 'each set says where it comes from');
    const values = { ...p.current, maxWeeklyHours: 40 };
    assert.equal((await sys.call('/api/admin/labor/params', { validFrom: '2030-01-01', values, source: 'Prueba de un cambio futuro' })).status, 200);
    assert.equal((await sys.call('/api/admin/labor/params', { validFrom: '2030-01-01', values, source: 'Repetido otra vez' })).body.error, 'PARAMS_DATE_TAKEN');
    const hol = (await ops.call('/api/admin/labor/holidays?year=2026')).body.holidays;
    assert.equal(hol.length, 19);
    assert.ok(hol.some((x: any) => x.date === '2026-07-13' && /Chiquinquirá/.test(x.name)));
    const add = await sys.call('/api/admin/labor/holidays', { date: '2026-12-31', name: 'Día cívico de prueba' });
    assert.equal(add.status, 200);
    assert.equal((await sys.call(`/api/admin/labor/holidays/${add.body.holiday.id}`, undefined, 'DELETE')).status, 200);
  });

  await t.test('Ley 1581: a former employee\'s personal data is erased, their hours stay', async () => {
    assert.equal((await sys.call(`/api/admin/staff/${ana}/erase`, { reason: 'Solicitud de la titular' })).body.error, 'EMPLOYEE_ACTIVE');
    await ops.call(`/api/admin/staff/${ana}`, { active: false, endDate: today }, 'PATCH');
    assert.equal((await ops.call(`/api/admin/staff/${ana}/erase`, { reason: 'Solicitud de la titular' })).status, 403, 'admin only');
    assert.equal((await sys.call(`/api/admin/staff/${ana}/erase`, { reason: 'Solicitud de la titular' })).status, 200);
    const e = (await store.employees.get(ana))!;
    assert.equal(e.sensitive, null);
    assert.equal(e.pinHash, null);
    assert.match(e.name, /^Persona retirada/);
    assert.ok((await store.timeEntries.find({ restaurantId: 'kaonashi', employeeId: ana })).length > 0);
  });

  await t.test('another restaurant\'s staff is invisible and cannot clock in here', async () => {
    const ts = new Date().toISOString();
    const { hashPassword } = await import('../src/lib/security/password');
    const { hash, salt } = hashPassword('4321');
    await store.employees.create({ restaurantId: 'otro', id: 'emp_otro', name: 'Ajeno Uno', position: 'X', contractType: 'informal', startDate: '2026-01-01', active: true, pinHash: hash, pinSalt: salt, createdAt: ts, updatedAt: ts });
    assert.ok(!(await sys.call('/api/admin/staff')).body.employees.some((e: any) => e.id === 'emp_otro'));
    assert.equal((await sys.call('/api/admin/staff/emp_otro', { name: 'Hack' }, 'PATCH')).status, 404);
    assert.equal((await sys.call('/api/admin/staff/emp_otro/sensitive')).status, 404);
    assert.equal((await kiosk.call('/api/kiosk/punch', { employeeId: 'emp_otro', pin: '4321' })).body.error, 'INVALID_PIN');
    assert.equal((await kitchen.call('/api/admin/shifts', { employeeId: 'emp_otro', date: nextMonday, start: '08:00', end: '09:00' })).status, 404);
    void localToUtc;
  });
});
