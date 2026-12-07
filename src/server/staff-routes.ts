// KAONASHI — staff, weekly shifts, swaps between colleagues, clocking in at the restaurant and hour classification.
// Sensitive employee data is encrypted and only the admin role reads it; every change and correction is audited.
import crypto from 'node:crypto';
import type { Express, NextFunction, Request, Response, Router } from 'express';
import { z } from 'zod';
import type { Store } from './store';
import type { Permission } from '../lib/security/authorize';
import { CONTRACT_TYPES, type Employee, type EmployeeSensitive, type Kiosk, type LaborParameters, type Shift, type ShiftSwap, type TimeEntry } from '../lib/types';
import { audit, clearCookie, clearRate, ipHashOf, rateLimit, setCookie, tooMany } from './security';
import { getCookieName } from '../lib/cookies';
import { getEnv } from '../lib/env';
import { hashPassword, verifyPassword } from '../lib/security/password';
import { encryptJson, decryptJson, piiAvailable, PiiKeyMissing } from './pii';
import { colombianHolidays } from '../lib/holidays';
import {
  addDaysIso, classifyHours, defaultLaborParameters, emptyBuckets, HOUR_BUCKETS, localParts, localToUtc, mondayOf, paramsAt,
  scheduleWarnings, shiftInterval, shiftMinutes, type Buckets,
} from '../lib/labor';
import { exportToCsv } from '../lib/csv';

type Handler = (req: Request, res: Response) => Promise<unknown>;
const h = (fn: Handler) => (req: Request, res: Response, next: NextFunction) => fn(req, res).catch(next);

interface Deps {
  S: () => Promise<Store>;
  perm: (...p: Permission[]) => any;
  RID: string;
}

const DATE = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const HHMM = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const LOCAL_DT = z.string().regex(/^\d{4}-\d{2}-\d{2}T([01]\d|2[0-3]):[0-5]\d$/);
const PIN = z.string().regex(/^\d{4,6}$/);
const REASON = z.string().trim().min(5).max(200);
const QR_WINDOW_MS = 60_000;

/** "Ana María Gómez" → "Ana María G.": enough to find yourself at the clock, without the full name on a shared screen. */
export function clockLabel(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length <= 1) return parts[0] || '';
  const last = parts[parts.length - 1];
  return `${parts.slice(0, -1).join(' ')} ${last[0]}.`;
}

const mask = (last4?: string | null) => (last4 ? `••••${last4}` : null);
const last4 = (s?: string) => {
  const d = String(s || '').replace(/\D/g, '');
  return d ? d.slice(-4) : null;
};

export function registerStaffRoutes(app: Express, api: Router, { S, perm, RID }: Deps) {
  const mine = <T extends { restaurantId?: string }>(doc: T | null | undefined): doc is T => !!doc && doc.restaurantId === RID;
  const now = () => new Date().toISOString();
  const actor = (req: Request) => ({ actor: req.auth!.userId, role: req.auth!.role, ipHash: ipHashOf(req) });

  const employeeView = (e: Employee) => ({
    id: e.id, name: e.name, position: e.position, contractType: e.contractType, startDate: e.startDate, endDate: e.endDate || null,
    active: e.active, hasPin: Boolean(e.pinHash), doc: mask(e.docLast4), account: mask(e.accountLast4), hasSensitive: Boolean(e.sensitive), erased: Boolean(e.erasedAt),
  });

  // ---------------------------------------------------------------- Labor parameters and holidays (data, not code)
  async function laborParamsOf(store: Store): Promise<LaborParameters[]> {
    let sets = await store.laborParams.find({ restaurantId: RID }, { orderBy: 'validFrom' });
    if (!sets.length) {
      const ts = now();
      await store.laborParams.insertMany(defaultLaborParameters().map((p) => ({ ...p, restaurantId: RID, id: `lp_${RID}_${p.validFrom}`, createdBy: 'system', createdAt: ts })));
      sets = await store.laborParams.find({ restaurantId: RID }, { orderBy: 'validFrom' });
    }
    return sets;
  }

  /** Holidays of the years touched, generated from the law the first time a year is needed; the admin can then edit them. */
  async function holidaysFor(store: Store, years: number[]): Promise<Set<string>> {
    for (const y of [...new Set(years)]) {
      const marker = `hy_${RID}_${y}`;
      if (await store.holidayYears.get(marker)) continue;
      const ts = now();
      await store.holidays.insertMany(colombianHolidays(y).map((x) => ({ restaurantId: RID, id: `hol_${RID}_${x.date}`, date: x.date, name: x.name, source: 'law' as const, createdAt: ts })));
      await store.holidayYears.insertMany([{ id: marker, restaurantId: RID, year: y, createdAt: ts }]);
    }
    const rows = await store.holidays.find({ restaurantId: RID }, { limit: 2000 });
    return new Set(rows.map((r) => r.date));
  }
  const yearsBetween = (from: string, to: string) => {
    const out: number[] = [];
    for (let y = Number(from.slice(0, 4)); y <= Number(to.slice(0, 4)); y++) out.push(y);
    return out;
  };

  api.get('/admin/labor/params', perm('attendance:manage', 'labor:params'), h(async (_req, res) => {
    const store = await S();
    const sets = await laborParamsOf(store);
    res.json({ sets, current: paramsAt(sets, localParts(Date.now()).date) });
  }));

  const valuesSchema = z.object({
    maxWeeklyHours: z.number().min(1).max(80),
    maxDailyHours: z.number().min(1).max(16),
    nightStart: HHMM,
    nightEnd: HHMM,
    nightSurchargePct: z.number().min(0).max(300),
    sundayHolidaySurchargePct: z.number().min(0).max(300),
    overtimeDayPct: z.number().min(0).max(300),
    overtimeNightPct: z.number().min(0).max(300),
  });
  /** Sets are never edited: a new dated set replaces the old one from its date, so past weeks keep their rules. */
  api.post('/admin/labor/params', perm('labor:params'), h(async (req, res) => {
    const store = await S();
    const p = z.object({ validFrom: DATE, values: valuesSchema, source: z.string().trim().min(5).max(400) }).safeParse(req.body);
    if (!p.success) return res.status(400).json({ error: 'INVALID_PARAMS' });
    const id = `lp_${RID}_${p.data.validFrom}`;
    if (await store.laborParams.get(id)) return res.status(409).json({ error: 'PARAMS_DATE_TAKEN' });
    await laborParamsOf(store);
    const set: LaborParameters = { restaurantId: RID, id, ...p.data, createdBy: req.auth!.userId, createdAt: now() };
    await store.laborParams.create(set);
    await audit(store, { ...actor(req), action: 'labor.params_create', resource: id, outcome: 'success', after: set });
    res.json({ set });
  }));

  api.get('/admin/labor/holidays', perm('attendance:manage', 'labor:params', 'staff:read'), h(async (req, res) => {
    const store = await S();
    const year = Number(req.query.year) || Number(localParts(Date.now()).date.slice(0, 4));
    if (year < 2020 || year > 2100) return res.status(400).json({ error: 'INVALID_YEAR' });
    await holidaysFor(store, [year]);
    const holidays = (await store.holidays.find({ restaurantId: RID, date: { gte: `${year}-01-01`, lte: `${year}-12-31` } }, { orderBy: 'date' }));
    res.json({ year, holidays });
  }));

  api.post('/admin/labor/holidays', perm('labor:params'), h(async (req, res) => {
    const store = await S();
    const p = z.object({ date: DATE, name: z.string().trim().min(3).max(80) }).safeParse(req.body);
    if (!p.success) return res.status(400).json({ error: 'INVALID_HOLIDAY' });
    await holidaysFor(store, [Number(p.data.date.slice(0, 4))]);
    const id = `hol_${RID}_${p.data.date}`;
    if (await store.holidays.get(id)) return res.status(409).json({ error: 'HOLIDAY_EXISTS' });
    const hday = { restaurantId: RID, id, ...p.data, source: 'manual' as const, createdAt: now() };
    await store.holidays.create(hday);
    await audit(store, { ...actor(req), action: 'labor.holiday_add', resource: p.data.date, outcome: 'success', after: hday });
    res.json({ holiday: hday });
  }));

  api.delete('/admin/labor/holidays/:id', perm('labor:params'), h(async (req, res) => {
    const store = await S();
    const hday = await store.holidays.get(req.params.id);
    if (!mine(hday)) return res.status(404).json({ error: 'HOLIDAY_NOT_FOUND' });
    await store.holidays.delete(hday.id);
    await audit(store, { ...actor(req), action: 'labor.holiday_remove', resource: hday.date, outcome: 'success', before: hday });
    res.json({ ok: true });
  }));

  // ---------------------------------------------------------------- Staff
  api.get('/admin/staff', perm('staff:read'), h(async (_req, res) => {
    const store = await S();
    const employees = (await store.employees.find({ restaurantId: RID }, { orderBy: 'name', limit: 500 })).map(employeeView);
    res.json({ employees, contractTypes: CONTRACT_TYPES, piiAvailable: await piiAvailable(store) });
  }));

  const sensitiveSchema = z.object({
    docType: z.enum(['CC', 'CE', 'PPT', 'PP', 'TI']).optional(),
    docNumber: z.string().trim().regex(/^[A-Za-z0-9-]{3,20}$/).optional(),
    payKind: z.enum(['monthly', 'hourly']).optional(),
    // COP minor units are whole pesos: up to $100.000.000 a month and $1.000.000 an hour.
    salaryMinor: z.number().int().min(0).max(100_000_000).optional(),
    hourlyMinor: z.number().int().min(0).max(1_000_000).optional(),
    eps: z.string().trim().max(60).optional(),
    pensionFund: z.string().trim().max(60).optional(),
    arl: z.string().trim().max(60).optional(),
    arlRiskLevel: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4), z.literal(5)]).optional(),
    ccf: z.string().trim().max(60).optional(),
    bank: z.string().trim().max(60).optional(),
    accountType: z.enum(['savings', 'checking', 'nequi', 'daviplata']).optional(),
    accountNumber: z.string().trim().regex(/^[0-9-]{4,30}$/).optional(),
    phone: z.string().trim().max(20).optional(),
    emergencyContact: z.string().trim().max(120).optional(),
  });
  const baseSchema = z.object({
    name: z.string().trim().min(2).max(80),
    position: z.string().trim().min(2).max(60),
    contractType: z.enum(CONTRACT_TYPES),
    startDate: DATE,
    endDate: DATE.nullable().optional(),
  });

  api.post('/admin/staff', perm('staff:manage'), h(async (req, res) => {
    const store = await S();
    const p = baseSchema.safeParse(req.body);
    if (!p.success) return res.status(400).json({ error: 'INVALID_EMPLOYEE' });
    const ts = now();
    const e: Employee = { restaurantId: RID, id: `emp_${crypto.randomUUID().slice(0, 12)}`, ...p.data, endDate: p.data.endDate || null, active: true, createdAt: ts, updatedAt: ts };
    await store.employees.create(e);
    await audit(store, { ...actor(req), action: 'staff.create', resource: e.id, outcome: 'success', after: { name: e.name, position: e.position, contractType: e.contractType, startDate: e.startDate } });
    res.json({ employee: employeeView(e) });
  }));

  api.patch('/admin/staff/:id', perm('staff:manage'), h(async (req, res) => {
    const store = await S();
    const p = baseSchema.partial().extend({ active: z.boolean().optional() }).safeParse(req.body);
    if (!p.success || !Object.keys(p.data).length) return res.status(400).json({ error: 'INVALID_EMPLOYEE' });
    const e = await store.employees.get(req.params.id);
    if (!mine(e) || e.erasedAt) return res.status(404).json({ error: 'EMPLOYEE_NOT_FOUND' });
    const updated = await store.employees.update(e.id, { ...p.data, updatedAt: now() });
    await audit(store, { ...actor(req), action: 'staff.update', resource: e.id, outcome: 'success', before: Object.fromEntries(Object.keys(p.data).map((k) => [k, (e as any)[k]])), after: p.data });
    res.json({ employee: employeeView(updated) });
  }));

  /** Reading sensitive data is itself recorded: who looked at whose file, and when. */
  api.get('/admin/staff/:id/sensitive', perm('staff:sensitive'), h(async (req, res) => {
    const store = await S();
    const e = await store.employees.get(req.params.id);
    if (!mine(e)) return res.status(404).json({ error: 'EMPLOYEE_NOT_FOUND' });
    try {
      const data = (await decryptJson<EmployeeSensitive>(store, e.sensitive)) || {};
      await audit(store, { ...actor(req), action: 'staff.sensitive_read', resource: e.id, outcome: 'success' });
      res.set('Cache-Control', 'no-store').json({ sensitive: data });
    } catch (err) {
      if (err instanceof PiiKeyMissing) return res.status(503).json({ error: 'PII_KEY_MISSING' });
      throw err;
    }
  }));

  api.put('/admin/staff/:id/sensitive', perm('staff:sensitive'), h(async (req, res) => {
    const store = await S();
    const p = sensitiveSchema.safeParse(req.body);
    if (!p.success) return res.status(400).json({ error: 'INVALID_SENSITIVE' });
    const e = await store.employees.get(req.params.id);
    if (!mine(e) || e.erasedAt) return res.status(404).json({ error: 'EMPLOYEE_NOT_FOUND' });
    try {
      const sensitive = await encryptJson(store, p.data);
      await store.employees.update(e.id, { sensitive, docLast4: last4(p.data.docNumber), accountLast4: last4(p.data.accountNumber), updatedAt: now() });
    } catch (err) {
      if (err instanceof PiiKeyMissing) return res.status(503).json({ error: 'PII_KEY_MISSING' });
      throw err;
    }
    // The audit records which fields changed, never their values.
    await audit(store, { ...actor(req), action: 'staff.sensitive_update', resource: e.id, outcome: 'success', details: { fields: Object.keys(p.data).sort() } });
    res.json({ ok: true, employee: employeeView((await store.employees.get(e.id))!) });
  }));

  /** Sets the clock-in PIN. Without one in the request, a random PIN is generated and shown once. */
  api.post('/admin/staff/:id/pin', perm('staff:manage'), h(async (req, res) => {
    const store = await S();
    const p = z.object({ pin: PIN.optional() }).safeParse(req.body || {});
    if (!p.success) return res.status(400).json({ error: 'INVALID_PIN' });
    const e = await store.employees.get(req.params.id);
    if (!mine(e) || e.erasedAt) return res.status(404).json({ error: 'EMPLOYEE_NOT_FOUND' });
    const pin = p.data.pin || String(crypto.randomInt(0, 10000)).padStart(4, '0');
    const { hash, salt } = hashPassword(pin);
    await store.employees.update(e.id, { pinHash: hash, pinSalt: salt, updatedAt: now() });
    await clearRate(store, `pin:${RID}:${e.id}`);
    await audit(store, { ...actor(req), action: 'staff.pin_set', resource: e.id, outcome: 'success' });
    res.set('Cache-Control', 'no-store').json({ ok: true, pin: p.data.pin ? undefined : pin });
  }));

  /**
   * Ley 1581: a former employee may ask for their data to be deleted. Contact, ids, pay and bank details are erased;
   * the hours worked stay (labor records must be kept) under a neutral name.
   */
  api.post('/admin/staff/:id/erase', perm('staff:sensitive'), h(async (req, res) => {
    const store = await S();
    const p = z.object({ reason: REASON }).safeParse(req.body);
    if (!p.success) return res.status(400).json({ error: 'REASON_REQUIRED' });
    const e = await store.employees.get(req.params.id);
    if (!mine(e) || e.erasedAt) return res.status(404).json({ error: 'EMPLOYEE_NOT_FOUND' });
    if (e.active) return res.status(409).json({ error: 'EMPLOYEE_ACTIVE' });
    const ts = now();
    await store.employees.update(e.id, { name: `Persona retirada ${e.id.slice(-4)}`, sensitive: null, docLast4: null, accountLast4: null, pinHash: null, pinSalt: null, portalCodeHash: null, erasedAt: ts, updatedAt: ts });
    await audit(store, { ...actor(req), action: 'staff.erase', resource: e.id, outcome: 'success', details: { reason: p.data.reason } });
    res.json({ ok: true });
  }));

  // ---------------------------------------------------------------- Shifts
  async function shiftsBetween(store: Store, from: string, to: string, q?: any) {
    return store.shifts.find({ restaurantId: RID, date: { gte: from, lte: to } }, { orderBy: 'date', limit: 3000 }, q);
  }

  api.get('/admin/shifts', perm('staff:read'), h(async (req, res) => {
    const store = await S();
    const from = DATE.safeParse(req.query.from).success ? String(req.query.from) : mondayOf(localParts(Date.now()).date);
    const to = DATE.safeParse(req.query.to).success ? String(req.query.to) : addDaysIso(from, 6);
    if (Date.parse(to) - Date.parse(from) > 62 * 86_400_000 || to < from) return res.status(400).json({ error: 'INVALID_RANGE' });
    const [sets, shifts, swaps, employees] = await Promise.all([
      laborParamsOf(store),
      shiftsBetween(store, mondayOf(from), addDaysIso(mondayOf(to), 6)),
      store.shiftSwaps.find({ restaurantId: RID, status: 'pending' }, { orderBy: 'createdAt', limit: 200 }),
      store.employees.find({ restaurantId: RID, active: true }, { orderBy: 'name' }),
    ]);
    const holidays = await holidaysFor(store, yearsBetween(from, to));
    res.json({
      from, to,
      shifts: shifts.filter((s) => s.date >= from && s.date <= to),
      warnings: scheduleWarnings(shifts, sets).filter((w) => w.date >= mondayOf(from) && w.date <= to),
      swaps, employees: employees.map(employeeView),
      holidays: [...holidays].filter((d) => d >= from && d <= to),
      params: paramsAt(sets, from),
    });
  }));

  const shiftSchema = z.object({ employeeId: z.string().max(40), date: DATE, start: HHMM, end: HHMM, note: z.string().trim().max(120).optional() });

  /** A person cannot be in two places at once; longer weeks or days than the law allows are warned, not blocked. */
  async function overlapping(store: Store, employeeId: string, s: Pick<Shift, 'date' | 'start' | 'end'>, exceptId: string | null, q?: any) {
    const near = await store.shifts.find({ restaurantId: RID, employeeId, status: 'scheduled', date: { gte: addDaysIso(s.date, -1), lte: addDaysIso(s.date, 1) } }, {}, q);
    const [a, b] = shiftInterval(s);
    return near.some((x) => x.id !== exceptId && (() => { const [c, d] = shiftInterval(x); return a < d && c < b; })());
  }

  async function warningsFor(store: Store, employeeId: string, date: string) {
    const sets = await laborParamsOf(store);
    const week = await store.shifts.find({ restaurantId: RID, employeeId, date: { gte: mondayOf(date), lte: addDaysIso(mondayOf(date), 6) } });
    return scheduleWarnings(week, sets);
  }

  api.post('/admin/shifts', perm('shifts:manage'), h(async (req, res) => {
    const store = await S();
    const p = shiftSchema.safeParse(req.body);
    if (!p.success) return res.status(400).json({ error: 'INVALID_SHIFT' });
    const emp = await store.employees.get(p.data.employeeId);
    if (!mine(emp) || !emp.active) return res.status(404).json({ error: 'EMPLOYEE_NOT_FOUND' });
    const r = await store.tx(async (q) => {
      await store.employees.getForUpdate(emp.id, q);
      if (await overlapping(store, emp.id, p.data, null, q)) return null;
      const ts = now();
      const s: Shift = { restaurantId: RID, id: `shf_${crypto.randomUUID().slice(0, 12)}`, ...p.data, minutes: shiftMinutes(p.data.start, p.data.end), status: 'scheduled', createdBy: req.auth!.userId, createdAt: ts, updatedAt: ts };
      await store.shifts.create(s, q);
      return s;
    });
    if (!r) return res.status(409).json({ error: 'SHIFT_OVERLAP' });
    await audit(store, { ...actor(req), action: 'shift.create', resource: r.id, outcome: 'success', after: { employeeId: r.employeeId, date: r.date, start: r.start, end: r.end } });
    res.json({ shift: r, warnings: await warningsFor(store, r.employeeId, r.date) });
  }));

  api.patch('/admin/shifts/:id', perm('shifts:manage'), h(async (req, res) => {
    const store = await S();
    const p = shiftSchema.omit({ employeeId: true }).partial().extend({ status: z.enum(['scheduled', 'cancelled']).optional() }).safeParse(req.body);
    if (!p.success || !Object.keys(p.data).length) return res.status(400).json({ error: 'INVALID_SHIFT' });
    const s = await store.shifts.get(req.params.id);
    if (!mine(s)) return res.status(404).json({ error: 'SHIFT_NOT_FOUND' });
    const next = { ...s, ...p.data };
    if (next.status === 'scheduled' && (await overlapping(store, s.employeeId, next, s.id))) return res.status(409).json({ error: 'SHIFT_OVERLAP' });
    const updated = await store.shifts.update(s.id, { ...p.data, minutes: shiftMinutes(next.start, next.end), updatedAt: now() });
    await audit(store, { ...actor(req), action: 'shift.update', resource: s.id, outcome: 'success', before: { date: s.date, start: s.start, end: s.end, status: s.status }, after: p.data });
    res.json({ shift: updated, warnings: await warningsFor(store, s.employeeId, updated.date) });
  }));

  /** Copies one week's schedule onto another, skipping what would overlap. */
  api.post('/admin/shifts/copy-week', perm('shifts:manage'), h(async (req, res) => {
    const store = await S();
    const p = z.object({ fromMonday: DATE, toMonday: DATE }).safeParse(req.body);
    if (!p.success || mondayOf(p.data.fromMonday) !== p.data.fromMonday || mondayOf(p.data.toMonday) !== p.data.toMonday || p.data.fromMonday === p.data.toMonday) return res.status(400).json({ error: 'INVALID_WEEK' });
    const source = (await shiftsBetween(store, p.data.fromMonday, addDaysIso(p.data.fromMonday, 6))).filter((s) => s.status === 'scheduled');
    const offset = Math.round((Date.parse(p.data.toMonday) - Date.parse(p.data.fromMonday)) / 86_400_000);
    let created = 0;
    let skipped = 0;
    for (const s of source) {
      const emp = await store.employees.get(s.employeeId);
      const target = { date: addDaysIso(s.date, offset), start: s.start, end: s.end };
      if (!mine(emp) || !emp.active || (await overlapping(store, s.employeeId, target, null))) {
        skipped++;
        continue;
      }
      const ts = now();
      await store.shifts.create({ ...s, ...target, id: `shf_${crypto.randomUUID().slice(0, 12)}`, createdBy: req.auth!.userId, createdAt: ts, updatedAt: ts });
      created++;
    }
    await audit(store, { ...actor(req), action: 'shift.copy_week', resource: p.data.toMonday, outcome: 'success', details: { from: p.data.fromMonday, created, skipped } });
    res.json({ ok: true, created, skipped });
  }));

  // ---------------------------------------------------------------- Swaps between colleagues
  async function createSwap(store: Store, shiftId: string, toEmployeeId: string, reason: string | undefined, requestedBy: string) {
    const s = await store.shifts.get(shiftId);
    if (!mine(s) || s.status !== 'scheduled') return { code: 404, error: 'SHIFT_NOT_FOUND' } as const;
    if (s.date < localParts(Date.now()).date) return { code: 409, error: 'SHIFT_PAST' } as const;
    const to = await store.employees.get(toEmployeeId);
    if (!mine(to) || !to.active || to.id === s.employeeId) return { code: 404, error: 'EMPLOYEE_NOT_FOUND' } as const;
    if (await store.shiftSwaps.findOne({ restaurantId: RID, shiftId, status: 'pending' })) return { code: 409, error: 'SWAP_PENDING' } as const;
    const swap: ShiftSwap = { restaurantId: RID, id: `swp_${crypto.randomUUID().slice(0, 12)}`, shiftId, fromEmployeeId: s.employeeId, toEmployeeId, reason, status: 'pending', requestedBy, createdAt: now() };
    await store.shiftSwaps.create(swap);
    return { code: 200, swap } as const;
  }

  api.post('/admin/shift-swaps', perm('shifts:manage'), h(async (req, res) => {
    const store = await S();
    const p = z.object({ shiftId: z.string().max(40), toEmployeeId: z.string().max(40), reason: z.string().trim().max(200).optional() }).safeParse(req.body);
    if (!p.success) return res.status(400).json({ error: 'INVALID_SWAP' });
    const r = await createSwap(store, p.data.shiftId, p.data.toEmployeeId, p.data.reason, req.auth!.userId);
    if (r.code !== 200) return res.status(r.code).json({ error: r.error });
    await audit(store, { ...actor(req), action: 'shift.swap_request', resource: r.swap.id, outcome: 'success', after: { shiftId: r.swap.shiftId, from: r.swap.fromEmployeeId, to: r.swap.toEmployeeId } });
    res.json({ swap: r.swap });
  }));

  api.post('/admin/shift-swaps/:id/decide', perm('shifts:manage'), h(async (req, res) => {
    const store = await S();
    const p = z.object({ approve: z.boolean(), note: z.string().trim().max(200).optional() }).safeParse(req.body);
    if (!p.success) return res.status(400).json({ error: 'INVALID_DECISION' });
    const r = await store.tx(async (q) => {
      const swap = await store.shiftSwaps.getForUpdate(req.params.id, q);
      if (!mine(swap)) return { code: 404, error: 'SWAP_NOT_FOUND' } as const;
      if (swap.status !== 'pending') return { code: 409, error: 'SWAP_DECIDED' } as const;
      const s = await store.shifts.getForUpdate(swap.shiftId, q);
      if (!mine(s) || s.status !== 'scheduled' || s.employeeId !== swap.fromEmployeeId) return { code: 409, error: 'SHIFT_CHANGED' } as const;
      if (p.data.approve && (await overlapping(store, swap.toEmployeeId, s, s.id, q))) return { code: 409, error: 'SWAP_OVERLAP' } as const;
      const ts = now();
      await store.shiftSwaps.update(swap.id, { status: p.data.approve ? 'approved' : 'rejected', decidedBy: req.auth!.userId, decisionNote: p.data.note, decidedAt: ts }, q);
      if (p.data.approve) await store.shifts.update(s.id, { employeeId: swap.toEmployeeId, updatedAt: ts }, q);
      return { code: 200, swap, shift: s } as const;
    });
    if (r.code !== 200) return res.status(r.code).json({ error: r.error });
    await audit(store, { ...actor(req), action: p.data.approve ? 'shift.swap_approve' : 'shift.swap_reject', resource: req.params.id, outcome: 'success', details: { shiftId: r.shift.id, note: p.data.note } });
    res.json({ ok: true, warnings: p.data.approve ? await warningsFor(store, r.swap.toEmployeeId, r.shift.date) : [] });
  }));

  // ---------------------------------------------------------------- Clock-in devices at the restaurant
  const kioskSecret = () => crypto.createHash('sha256').update(`kiosk-qr|${getEnv().SESSION_SECRET}`).digest();
  const qrCode = (kioskId: string, window: number) => crypto.createHmac('sha256', kioskSecret()).update(`${kioskId}|${window}`).digest('base64url').slice(0, 22);

  async function kioskOfRequest(store: Store, req: Request): Promise<Kiosk | null> {
    const raw = (req as any).cookies?.[getCookieName('kiosk')] || parseCookie(req.headers.cookie, getCookieName('kiosk'));
    if (!raw || typeof raw !== 'string') return null;
    const [id, token] = raw.split('.');
    if (!id || !token) return null;
    const k = await store.kiosks.get(id);
    if (!mine(k) || k.revokedAt) return null;
    const a = Buffer.from(crypto.createHash('sha256').update(token).digest('hex'));
    const b = Buffer.from(k.tokenHash);
    return a.length === b.length && crypto.timingSafeEqual(a, b) ? k : null;
  }

  /** Registers the device the admin is using (the tablet at the restaurant) as a clock. */
  api.post('/admin/attendance/kiosks', perm('attendance:manage'), h(async (req, res) => {
    const store = await S();
    const p = z.object({ name: z.string().trim().min(2).max(40) }).safeParse(req.body);
    if (!p.success) return res.status(400).json({ error: 'INVALID_KIOSK' });
    const token = crypto.randomBytes(32).toString('base64url');
    const k: Kiosk = { restaurantId: RID, id: `ksk_${crypto.randomUUID().slice(0, 12)}`, name: p.data.name, tokenHash: crypto.createHash('sha256').update(token).digest('hex'), createdBy: req.auth!.userId, createdAt: now(), revokedAt: null };
    await store.kiosks.create(k);
    setCookie(res, 'kiosk', `${k.id}.${token}`);
    await audit(store, { ...actor(req), action: 'attendance.kiosk_register', resource: k.id, outcome: 'success', after: { name: k.name } });
    res.json({ kiosk: { id: k.id, name: k.name, createdAt: k.createdAt } });
  }));

  api.get('/admin/attendance/kiosks', perm('attendance:manage'), h(async (req, res) => {
    const store = await S();
    const here = await kioskOfRequest(store, req);
    const kiosks = (await store.kiosks.find({ restaurantId: RID }, { orderBy: 'createdAt' })).map((k) => ({ id: k.id, name: k.name, createdAt: k.createdAt, revokedAt: k.revokedAt || null, thisDevice: here?.id === k.id }));
    res.json({ kiosks });
  }));

  api.post('/admin/attendance/kiosks/:id/revoke', perm('attendance:manage'), h(async (req, res) => {
    const store = await S();
    const k = await store.kiosks.get(req.params.id);
    if (!mine(k) || k.revokedAt) return res.status(404).json({ error: 'KIOSK_NOT_FOUND' });
    await store.kiosks.update(k.id, { revokedAt: now() });
    const here = await kioskOfRequest(store, req);
    if (here?.id === k.id) clearCookie(res, 'kiosk');
    await audit(store, { ...actor(req), action: 'attendance.kiosk_revoke', resource: k.id, outcome: 'success' });
    res.json({ ok: true });
  }));

  // ---------------------------------------------------------------- Clocking in and out
  async function clockList(store: Store) {
    const employees = (await store.employees.find({ restaurantId: RID, active: true }, { orderBy: 'name' })).filter((e) => e.pinHash && !e.erasedAt);
    const open = await store.timeEntries.find({ restaurantId: RID, clockOut: null, voided: { ne: 'true' } }, { limit: 500 });
    const working = new Set(open.map((o) => o.employeeId));
    return employees.map((e) => ({ id: e.id, label: clockLabel(e.name), working: working.has(e.id) }));
  }

  /** PIN check with lockout: five wrong PINs lock that person's PIN for 15 minutes, then longer. */
  async function checkPin(store: Store, req: Request, employeeId: string, pin: string): Promise<{ ok: true; employee: Employee } | { ok: false; status: number; body: any; retry?: number }> {
    const key = `pin:${RID}:${employeeId}`;
    const rl = await rateLimit(store, key, 5, 15 * 60_000, { lockout: true, consume: false });
    if (!rl.allowed) return { ok: false, status: 429, body: { error: 'RATE_LIMITED', retryAfterSeconds: rl.retryAfterSeconds }, retry: rl.retryAfterSeconds };
    const e = await store.employees.get(employeeId);
    const good = mine(e) && e.active && !e.erasedAt && e.pinHash && e.pinSalt && verifyPassword(pin, e.pinHash, e.pinSalt);
    if (!good) {
      await rateLimit(store, key, 5, 15 * 60_000, { lockout: true });
      await audit(store, { actor: `employee:${employeeId.slice(0, 40)}`, role: 'employee', action: 'attendance.pin_fail', resource: employeeId.slice(0, 40), outcome: 'failure', ipHash: ipHashOf(req) });
      return { ok: false, status: 401, body: { error: 'INVALID_PIN' } };
    }
    await clearRate(store, key);
    return { ok: true, employee: e as Employee };
  }

  /** Clock in when the person is not working, clock out when they are. A second tap within a minute repeats the last answer. */
  async function punch(store: Store, employee: Employee, source: 'kiosk' | 'qr', kioskId: string) {
    return store.tx(async (q) => {
      await store.employees.getForUpdate(employee.id, q);
      const ts = now();
      const open = await store.timeEntries.findOne({ restaurantId: RID, employeeId: employee.id, clockOut: null, voided: { ne: 'true' } }, q);
      if (open) {
        if (Date.now() - Date.parse(open.clockIn) < 60_000) return { action: 'in' as const, entry: open, repeated: true };
        const closed = await store.timeEntries.update(open.id, { clockOut: ts, updatedAt: ts }, q);
        return { action: 'out' as const, entry: closed, repeated: false };
      }
      const last = (await store.timeEntries.find({ restaurantId: RID, employeeId: employee.id, voided: { ne: 'true' } }, { orderBy: 'clockOut', desc: true, limit: 1 }, q))[0];
      if (last?.clockOut && Date.now() - Date.parse(last.clockOut) < 60_000) return { action: 'out' as const, entry: last, repeated: true };
      const entry: TimeEntry = { restaurantId: RID, id: `tme_${crypto.randomUUID().slice(0, 12)}`, employeeId: employee.id, clockIn: ts, clockOut: null, source, kioskId, corrections: [], createdAt: ts, updatedAt: ts };
      await store.timeEntries.create(entry, q);
      return { action: 'in' as const, entry, repeated: false };
    });
  }

  const punchSchema = z.object({ employeeId: z.string().max(40), pin: PIN });

  api.get('/kiosk/state', h(async (req, res) => {
    const store = await S();
    const k = await kioskOfRequest(store, req);
    if (!k) return res.status(401).json({ error: 'KIOSK_NOT_REGISTERED' });
    const w = Math.floor(Date.now() / QR_WINDOW_MS);
    res.set('Cache-Control', 'no-store').json({
      kiosk: { id: k.id, name: k.name },
      employees: await clockList(store),
      qr: { path: `/fichar/qr?k=${k.id}&c=${qrCode(k.id, w)}`, expiresInMs: (w + 1) * QR_WINDOW_MS - Date.now() },
    });
  }));

  api.post('/kiosk/punch', h(async (req, res) => {
    const store = await S();
    const k = await kioskOfRequest(store, req);
    if (!k) return res.status(401).json({ error: 'KIOSK_NOT_REGISTERED' });
    const p = punchSchema.safeParse(req.body);
    if (!p.success) return res.status(400).json({ error: 'INVALID_PIN' });
    const c = await checkPin(store, req, p.data.employeeId, p.data.pin);
    if (!c.ok) {
      if (c.retry) res.setHeader('Retry-After', String(c.retry));
      return res.status(c.status).json(c.body);
    }
    const r = await punch(store, c.employee, 'kiosk', k.id);
    if (!r.repeated) await audit(store, { actor: `employee:${c.employee.id}`, role: 'employee', action: `attendance.clock_${r.action}`, resource: r.entry.id, outcome: 'success', ipHash: ipHashOf(req), details: { kiosk: k.id } });
    res.json({ action: r.action, at: r.action === 'in' ? r.entry.clockIn : r.entry.clockOut, name: clockLabel(c.employee.name), repeated: r.repeated });
  }));

  /** The phone flow: the QR on the restaurant's screen changes every minute, so it only works standing in front of it. */
  async function kioskFromQr(store: Store, k: unknown, c: unknown): Promise<Kiosk | null> {
    if (typeof k !== 'string' || typeof c !== 'string' || k.length > 40 || c.length > 40) return null;
    const kiosk = await store.kiosks.get(k);
    if (!mine(kiosk) || kiosk.revokedAt) return null;
    const w = Math.floor(Date.now() / QR_WINDOW_MS);
    const ok = [w, w - 1].some((x) => {
      const a = Buffer.from(qrCode(kiosk.id, x));
      const b = Buffer.from(c);
      return a.length === b.length && crypto.timingSafeEqual(a, b);
    });
    return ok ? kiosk : null;
  }

  api.get('/attendance/qr', h(async (req, res) => {
    const store = await S();
    const k = await kioskFromQr(store, req.query.k, req.query.c);
    if (!k) return res.status(410).json({ error: 'QR_EXPIRED' });
    res.set('Cache-Control', 'no-store').json({ kiosk: { name: k.name }, employees: await clockList(store) });
  }));

  api.post('/attendance/qr-punch', h(async (req, res) => {
    const store = await S();
    const rl = await rateLimit(store, `qrpunch:${ipHashOf(req)}`, 30, 15 * 60_000);
    if (!rl.allowed) return tooMany(res, rl);
    const k = await kioskFromQr(store, req.body?.k, req.body?.c);
    if (!k) return res.status(410).json({ error: 'QR_EXPIRED' });
    const p = punchSchema.safeParse(req.body);
    if (!p.success) return res.status(400).json({ error: 'INVALID_PIN' });
    const c = await checkPin(store, req, p.data.employeeId, p.data.pin);
    if (!c.ok) {
      if (c.retry) res.setHeader('Retry-After', String(c.retry));
      return res.status(c.status).json(c.body);
    }
    const r = await punch(store, c.employee, 'qr', k.id);
    if (!r.repeated) await audit(store, { actor: `employee:${c.employee.id}`, role: 'employee', action: `attendance.clock_${r.action}`, resource: r.entry.id, outcome: 'success', ipHash: ipHashOf(req), details: { kiosk: k.id, via: 'qr' } });
    res.json({ action: r.action, at: r.action === 'in' ? r.entry.clockIn : r.entry.clockOut, name: clockLabel(c.employee.name), repeated: r.repeated });
  }));

  /** At the clock, a person sees their next two weeks of shifts (after their PIN). */
  api.post('/kiosk/my-shifts', h(async (req, res) => {
    const store = await S();
    if (!(await kioskOfRequest(store, req))) return res.status(401).json({ error: 'KIOSK_NOT_REGISTERED' });
    const p = punchSchema.safeParse(req.body);
    if (!p.success) return res.status(400).json({ error: 'INVALID_PIN' });
    const c = await checkPin(store, req, p.data.employeeId, p.data.pin);
    if (!c.ok) return res.status(c.status).json(c.body);
    const today = localParts(Date.now()).date;
    const shifts = (await store.shifts.find({ restaurantId: RID, employeeId: c.employee.id, status: 'scheduled', date: { gte: today, lte: addDaysIso(today, 14) } }, { orderBy: 'date' }));
    res.set('Cache-Control', 'no-store').json({ shifts: shifts.map((s) => ({ id: s.id, date: s.date, start: s.start, end: s.end })) });
  }));

  /** Swap asked at the clock: both colleagues confirm with their own PIN; a manager still approves it. */
  api.post('/kiosk/swap', h(async (req, res) => {
    const store = await S();
    if (!(await kioskOfRequest(store, req))) return res.status(401).json({ error: 'KIOSK_NOT_REGISTERED' });
    const p = z.object({ shiftId: z.string().max(40), fromEmployeeId: z.string().max(40), fromPin: PIN, toEmployeeId: z.string().max(40), toPin: PIN, reason: z.string().trim().max(200).optional() }).safeParse(req.body);
    if (!p.success) return res.status(400).json({ error: 'INVALID_SWAP' });
    const a = await checkPin(store, req, p.data.fromEmployeeId, p.data.fromPin);
    if (!a.ok) return res.status(a.status).json({ ...a.body, who: 'from' });
    const b = await checkPin(store, req, p.data.toEmployeeId, p.data.toPin);
    if (!b.ok) return res.status(b.status).json({ ...b.body, who: 'to' });
    const s = await store.shifts.get(p.data.shiftId);
    if (!mine(s) || s.employeeId !== a.employee.id) return res.status(404).json({ error: 'SHIFT_NOT_FOUND' });
    const r = await createSwap(store, s.id, b.employee.id, p.data.reason, 'kiosk');
    if (r.code !== 200) return res.status(r.code).json({ error: r.error });
    await audit(store, { actor: `employee:${a.employee.id}`, role: 'employee', action: 'shift.swap_request', resource: r.swap.id, outcome: 'success', ipHash: ipHashOf(req), details: { shiftId: s.id, to: b.employee.id, confirmedBy: 'both_pins' } });
    res.json({ swap: { id: r.swap.id, status: r.swap.status } });
  }));

  // ---------------------------------------------------------------- Attendance records, corrections and hours
  async function attendanceReport(store: Store, from: string, to: string, employeeId?: string) {
    const sets = await laborParamsOf(store);
    const holidays = await holidaysFor(store, yearsBetween(mondayOf(from), to));
    // From the Monday before, so weekly overtime counts the whole week.
    const startUtc = new Date(localToUtc(mondayOf(from), '00:00')).toISOString();
    const endUtc = new Date(localToUtc(addDaysIso(to, 1), '00:00')).toISOString();
    const where: any = { restaurantId: RID, clockIn: { gte: startUtc, lte: endUtc } };
    if (employeeId) where.employeeId = employeeId;
    const entries = (await store.timeEntries.find(where, { orderBy: 'clockIn', limit: 5000 })).filter((e) => e.clockIn < endUtc);
    const employees = await store.employees.find({ restaurantId: RID }, { orderBy: 'name' });
    const people = employees.map((emp) => {
      const mineEntries = entries.filter((e) => e.employeeId === emp.id && !e.voided);
      const c = classifyHours(mineEntries, sets, holidays);
      const inRange = mineEntries.filter((e) => localParts(Date.parse(e.clockIn)).date >= from);
      const totals: Buckets = emptyBuckets();
      for (const e of inRange) for (const b of HOUR_BUCKETS) totals[b] += c.byEntry[e.id]?.[b] || 0;
      return { employee: employeeView(emp), totals, workedMinutes: HOUR_BUCKETS.reduce((a, b) => a + totals[b], 0), open: inRange.filter((e) => !e.clockOut).length, missingParams: c.missingParams, byEntry: c.byEntry };
    }).filter((p) => p.workedMinutes > 0 || p.open > 0);
    const visible = entries.filter((e) => localParts(Date.parse(e.clockIn)).date >= from);
    return { entries: visible, people };
  }

  const rangeOf = (req: Request) => {
    const today = localParts(Date.now()).date;
    const from = DATE.safeParse(req.query.from).success ? String(req.query.from) : mondayOf(today);
    const to = DATE.safeParse(req.query.to).success ? String(req.query.to) : today;
    return to >= from && Date.parse(to) - Date.parse(from) <= 62 * 86_400_000 ? { from, to } : null;
  };

  api.get('/admin/attendance', perm('attendance:manage'), h(async (req, res) => {
    const store = await S();
    const r = rangeOf(req);
    if (!r) return res.status(400).json({ error: 'INVALID_RANGE' });
    const report = await attendanceReport(store, r.from, r.to, typeof req.query.employeeId === 'string' ? req.query.employeeId.slice(0, 40) : undefined);
    res.json({ ...r, entries: report.entries, people: report.people.map(({ byEntry, ...p }) => p), byEntry: Object.assign({}, ...report.people.map((p) => p.byEntry)) });
  }));

  api.get('/admin/attendance/export.csv', perm('attendance:manage'), h(async (req, res) => {
    const store = await S();
    const r = rangeOf(req);
    if (!r) return res.status(400).json({ error: 'INVALID_RANGE' });
    const report = await attendanceReport(store, r.from, r.to);
    const hours = (m: number) => (Math.round((m / 60) * 100) / 100).toFixed(2).replace('.', ',');
    const rows = report.people.map((p) => ({ name: p.employee.name, position: p.employee.position, worked: hours(p.workedMinutes), open: p.open, ...Object.fromEntries(HOUR_BUCKETS.map((b) => [b, hours(p.totals[b])])) }));
    const labels: Record<string, string> = {
      ordinaryDay: 'Ordinarias diurnas', ordinaryNight: 'Ordinarias nocturnas', holidayDay: 'Dominicales/festivas diurnas', holidayNight: 'Dominicales/festivas nocturnas',
      overtimeDay: 'Extra diurna', overtimeNight: 'Extra nocturna', overtimeHolidayDay: 'Extra dominical/festiva diurna', overtimeHolidayNight: 'Extra dominical/festiva nocturna',
    };
    const csv = exportToCsv(rows, [
      { key: 'name', header: 'Persona' }, { key: 'position', header: 'Cargo' }, { key: 'worked', header: 'Horas trabajadas' },
      ...HOUR_BUCKETS.map((b) => ({ key: b, header: labels[b] })), { key: 'open', header: 'Registros sin salida' },
    ]);
    await audit(store, { ...actor(req), action: 'attendance.export', resource: `${r.from}..${r.to}`, outcome: 'success', details: { rows: rows.length } });
    res.set('Content-Type', 'text/csv; charset=utf-8').set('Content-Disposition', `attachment; filename="horas-${r.from}-${r.to}.csv"`).set('Cache-Control', 'no-store').send('﻿' + csv);
  }));

  /** A record typed by a manager (someone forgot to clock). It carries its reason like any correction. */
  api.post('/admin/attendance', perm('attendance:manage'), h(async (req, res) => {
    const store = await S();
    const p = z.object({ employeeId: z.string().max(40), clockIn: LOCAL_DT, clockOut: LOCAL_DT.nullable().optional(), reason: REASON }).safeParse(req.body);
    if (!p.success) return res.status(400).json({ error: 'INVALID_ENTRY' });
    const emp = await store.employees.get(p.data.employeeId);
    if (!mine(emp)) return res.status(404).json({ error: 'EMPLOYEE_NOT_FOUND' });
    const toIso = (s: string) => new Date(localToUtc(s.slice(0, 10), s.slice(11))).toISOString();
    const clockIn = toIso(p.data.clockIn);
    const clockOut = p.data.clockOut ? toIso(p.data.clockOut) : null;
    if (clockOut && clockOut <= clockIn) return res.status(400).json({ error: 'OUT_BEFORE_IN' });
    if (clockIn > now()) return res.status(400).json({ error: 'FUTURE_ENTRY' });
    const ts = now();
    const entry: TimeEntry = {
      restaurantId: RID, id: `tme_${crypto.randomUUID().slice(0, 12)}`, employeeId: emp.id, clockIn, clockOut, source: 'manual',
      corrections: [{ at: ts, by: req.auth!.userId, reason: p.data.reason, before: { clockIn: null, clockOut: null, voided: false }, after: { clockIn, clockOut, voided: false } }],
      createdAt: ts, updatedAt: ts,
    };
    await store.timeEntries.create(entry);
    await audit(store, { ...actor(req), action: 'attendance.manual_entry', resource: entry.id, outcome: 'success', details: { employeeId: emp.id, clockIn, clockOut, reason: p.data.reason } });
    res.json({ entry });
  }));

  /** Corrections keep the history: what it said before, what it says now, who changed it and why. */
  api.patch('/admin/attendance/:id', perm('attendance:manage'), h(async (req, res) => {
    const store = await S();
    const p = z.object({ clockIn: LOCAL_DT.optional(), clockOut: LOCAL_DT.nullable().optional(), voided: z.boolean().optional(), reason: REASON }).safeParse(req.body);
    if (!p.success) return res.status(400).json({ error: 'REASON_REQUIRED' });
    const toIso = (s: string) => new Date(localToUtc(s.slice(0, 10), s.slice(11))).toISOString();
    const r = await store.tx(async (q) => {
      const e = await store.timeEntries.getForUpdate(req.params.id, q);
      if (!mine(e)) return { code: 404, error: 'ENTRY_NOT_FOUND' } as const;
      const before = { clockIn: e.clockIn, clockOut: e.clockOut, voided: Boolean(e.voided) };
      const after = {
        clockIn: p.data.clockIn ? toIso(p.data.clockIn) : e.clockIn,
        clockOut: p.data.clockOut === undefined ? e.clockOut : p.data.clockOut ? toIso(p.data.clockOut) : null,
        voided: p.data.voided ?? Boolean(e.voided),
      };
      if (after.clockOut && after.clockOut <= after.clockIn) return { code: 400, error: 'OUT_BEFORE_IN' } as const;
      if (after.clockOut && after.clockOut > now()) return { code: 400, error: 'FUTURE_ENTRY' } as const;
      const ts = now();
      const updated = await store.timeEntries.update(e.id, { ...after, corrections: [...(e.corrections || []), { at: ts, by: req.auth!.userId, reason: p.data.reason, before, after }], updatedAt: ts }, q);
      return { code: 200, entry: updated, before, after } as const;
    });
    if (r.code !== 200) return res.status(r.code).json({ error: r.error });
    await audit(store, { ...actor(req), action: 'attendance.correct', resource: r.entry.id, outcome: 'success', before: r.before, after: r.after, details: { reason: p.data.reason } });
    res.json({ entry: r.entry });
  }));

  // Used by the payroll routes (phase 6).
  return { laborParamsOf, holidaysFor, yearsBetween, checkPin, employeeView };
}
export type StaffHelpers = ReturnType<typeof registerStaffRoutes>;

export function parseCookie(header: string | undefined, name: string): string | null {
  if (!header) return null;
  for (const part of header.split(';')) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i).trim() === name) return decodeURIComponent(part.slice(i + 1).trim());
  }
  return null;
}
