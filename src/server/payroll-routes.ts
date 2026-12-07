// KAONASHI — payroll (phase 6): periods, novelties, pre-payroll with the values in force, approval, payment,
// transmission through the provider, PILA summary, termination drafts, the parallel trial with the accountant,
// and each employee's own payslips. Salaries are sensitive: only the admin role works here, and every step is audited.
import crypto from 'node:crypto';
import type { Express, NextFunction, Request, Response, Router } from 'express';
import { z } from 'zod';
import type { Store } from './store';
import type { Permission } from '../lib/security/authorize';
import type { Employee, EmployeeSensitive, PayrollParameterSet, PayrollPeriod, PayrollPeriodStatus, PayrollSettings } from '../lib/types';
import { PAYMENT_METHODS } from '../lib/types';
import { audit, clearCookie, ipHashOf, rateLimit, setCookie } from './security';
import { getCookieName } from '../lib/cookies';
import { getEnv } from '../lib/env';
import { decryptJson, PiiKeyMissing } from './pii';
import { addDaysIso, classifyHours, emptyBuckets, HOUR_BUCKETS, localParts, localToUtc, mondayOf, type Buckets } from '../lib/labor';
import {
  computePayroll, computeTermination, defaultPayrollParameters, NOVELTY_KINDS, PAYROLL_VALUE_KEYS, payrollParamsAt, periodBounds,
  TERMINATION_REASONS, type PayResult, type PayrollValues,
} from '../lib/payroll';
import { exportToCsv } from '../lib/csv';
import { getPayrollProvider } from './payroll-provider';
import { payslipPdf } from './payslip-pdf';
import { parseCookie, type StaffHelpers } from './staff-routes';

type Handler = (req: Request, res: Response) => Promise<unknown>;
const h = (fn: Handler) => (req: Request, res: Response, next: NextFunction) => fn(req, res).catch(next);

interface Deps {
  S: () => Promise<Store>;
  perm: (...p: Permission[]) => any;
  RID: string;
  staff: StaffHelpers;
}

const DATE = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const REASON = z.string().trim().min(5).max(200);
const PIN = z.string().regex(/^\d{4,6}$/);
const MONEY = z.number().int().min(0).max(1_000_000_000);
const CLOSED: PayrollPeriodStatus[] = ['approved', 'paid', 'transmitted'];
const DAY_KINDS = ['sick_leave', 'work_accident', 'paid_leave', 'unpaid_leave', 'vacation'];

const PORTAL_ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
const normalizeCode = (s: string) => String(s || '').toUpperCase().replace(/[^0-9A-Z]/g, '');
const hashCode = (s: string) => crypto.createHash('sha256').update(`portal|${normalizeCode(s)}`).digest('hex');

export function registerPayrollRoutes(app: Express, api: Router, { S, perm, RID, staff }: Deps) {
  const mine = <T extends { restaurantId?: string }>(doc: T | null | undefined): doc is T => !!doc && doc.restaurantId === RID;
  const now = () => new Date().toISOString();
  const actor = (req: Request) => ({ actor: req.auth!.userId, role: req.auth!.role, ipHash: ipHashOf(req) });
  const today = () => localParts(Date.now()).date;

  // ---------------------------------------------------------------- Parameters (data, validated by the accountant)
  async function payrollParamsOf(store: Store): Promise<PayrollParameterSet[]> {
    let sets = await store.payrollParams.find({ restaurantId: RID }, { orderBy: 'validFrom' });
    if (!sets.length) {
      const ts = now();
      await store.payrollParams.insertMany(defaultPayrollParameters().map((p) => ({ ...p, restaurantId: RID, id: `prp_${RID}_${p.validFrom}`, createdBy: 'system', createdAt: ts })));
      sets = await store.payrollParams.find({ restaurantId: RID }, { orderBy: 'validFrom' });
    }
    return sets;
  }
  const setAt = (sets: PayrollParameterSet[], date: string) => [...sets].filter((s) => s.validFrom <= date).sort((a, b) => (a.validFrom < b.validFrom ? 1 : -1))[0] || null;

  async function settingsOf(store: Store): Promise<PayrollSettings> {
    const id = `pst_${RID}`;
    const s = await store.payrollSettings.get(id);
    if (s) return s;
    const fresh: PayrollSettings = { restaurantId: RID, id, mode: 'parallel', officialSince: null, updatedAt: now() };
    await store.payrollSettings.insertMany([fresh]);
    return (await store.payrollSettings.get(id))!;
  }

  const pct = z.number().min(0).max(100).nullable();
  const valuesSchema = z.object({
    minWageMonthlyMinor: MONEY.nullable(), transportAllowanceMonthlyMinor: MONEY.nullable(), transportCapMinWages: z.number().min(0).max(100).nullable(),
    monthlyHours: z.number().min(1).max(400).nullable(), healthEmployeePct: pct, pensionEmployeePct: pct, solidarityPct: pct, solidarityFromMinWages: z.number().min(0).max(100).nullable(),
    healthEmployerPct: pct, pensionEmployerPct: pct, ccfPct: pct, senaPct: pct, icbfPct: pct, employerExonerated: z.boolean().nullable(),
    exonerationCapMinWages: z.number().min(0).max(100).nullable(), arlPctByLevel: z.array(pct).length(5), primaPct: pct, cesantiasPct: pct,
    cesantiasInterestAnnualPct: pct, vacationPct: pct, sickPayPct: pct, sickEmployerDays: z.number().int().min(0).max(30).nullable(),
    vacationDaysPerYear: z.number().min(0).max(60).nullable(), indemnityFirstYearDays: z.number().min(0).max(365).nullable(),
    indemnityNextYearsDays: z.number().min(0).max(365).nullable(), indemnityHighFirstYearDays: z.number().min(0).max(365).nullable(),
    indemnityHighNextYearsDays: z.number().min(0).max(365).nullable(), indemnityHighFromMinWages: z.number().min(0).max(100).nullable(),
  }).strict();

  api.get('/admin/payroll/params', perm('payroll:manage'), h(async (_req, res) => {
    const store = await S();
    const sets = await payrollParamsOf(store);
    const current = setAt(sets, today());
    res.json({ sets, currentId: current?.id || null, keys: PAYROLL_VALUE_KEYS });
  }));

  /** A new dated row. Rows are never edited, so every past calculation can still be explained with the values it used. */
  api.post('/admin/payroll/params', perm('payroll:approve'), h(async (req, res) => {
    const store = await S();
    const p = z.object({ validFrom: DATE, values: valuesSchema, source: z.string().trim().min(5).max(600) }).safeParse(req.body);
    if (!p.success) return res.status(400).json({ error: 'INVALID_PARAMS' });
    await payrollParamsOf(store);
    const id = `prp_${RID}_${p.data.validFrom}`;
    if (await store.payrollParams.get(id)) return res.status(409).json({ error: 'PARAMS_DATE_TAKEN' });
    const set: PayrollParameterSet = { restaurantId: RID, id, validFrom: p.data.validFrom, values: p.data.values as PayrollValues, source: p.data.source, createdBy: req.auth!.userId, createdAt: now() };
    await store.payrollParams.create(set);
    await audit(store, { ...actor(req), action: 'payroll.params_add', resource: id, outcome: 'success', after: { validFrom: set.validFrom, values: set.values, source: set.source } });
    res.json({ set });
  }));

  // ---------------------------------------------------------------- Settings: parallel trial or official
  api.get('/admin/payroll/settings', perm('payroll:manage'), h(async (_req, res) => {
    const store = await S();
    res.json({ settings: await settingsOf(store), provider: getPayrollProvider()?.name || null });
  }));

  api.post('/admin/payroll/settings', perm('payroll:approve'), h(async (req, res) => {
    const store = await S();
    const p = z.object({ mode: z.enum(['parallel', 'official']) }).safeParse(req.body);
    if (!p.success) return res.status(400).json({ error: 'INVALID_MODE' });
    const s = await settingsOf(store);
    if (p.data.mode === 'official') {
      const periods = await store.payrollPeriods.find({ restaurantId: RID }, { orderBy: 'start', limit: 500 });
      const clear = periods.filter((x) => x.results.length && compare(x).compared && compare(x).allClear);
      if (clear.length < 2) return res.status(409).json({ error: 'PARALLEL_NOT_CLEAR', clearPeriods: clear.length, needed: 2 });
    }
    const updated = await store.payrollSettings.update(s.id, { mode: p.data.mode, officialSince: p.data.mode === 'official' ? today() : null, updatedAt: now() });
    await audit(store, { ...actor(req), action: 'payroll.mode', resource: s.id, outcome: 'success', before: { mode: s.mode }, after: { mode: p.data.mode } });
    res.json({ settings: updated });
  }));

  // ---------------------------------------------------------------- Periods
  api.get('/admin/payroll/periods', perm('payroll:manage'), h(async (_req, res) => {
    const store = await S();
    const periods = await store.payrollPeriods.find({ restaurantId: RID }, { orderBy: 'start', desc: true, limit: 100 });
    res.json({ periods: periods.map(({ results, paramsUsed, parallel, parallelNotes, ...rest }) => ({ ...rest, people: results.length, netMinor: results.reduce((a, r) => a + r.totals.netMinor, 0), costMinor: results.reduce((a, r) => a + r.totals.employerCostMinor, 0) })) });
  }));

  api.post('/admin/payroll/periods', perm('payroll:manage'), h(async (req, res) => {
    const store = await S();
    const p = z.object({ kind: z.enum(['biweekly', 'monthly']), date: DATE }).safeParse(req.body);
    if (!p.success) return res.status(400).json({ error: 'INVALID_PERIOD' });
    const b = periodBounds(p.data.kind, p.data.date);
    const overlapping = await store.payrollPeriods.find({ restaurantId: RID, start: { lte: b.end } }, { limit: 500 });
    if (overlapping.some((x) => x.end >= b.start)) return res.status(409).json({ error: 'PERIOD_OVERLAP' });
    const ts = now();
    const period: PayrollPeriod = {
      restaurantId: RID, id: `pay_${RID}_${b.start}`, kind: p.data.kind, start: b.start, end: b.end, status: 'open', dirty: true, results: [], paramsUsed: null,
      calculatedAt: null, calculatedBy: null, approvedAt: null, approvedBy: null, payment: null, provider: null, adjusting: false, excusedShiftIds: [],
      history: [], parallel: {}, parallelNotes: {}, createdAt: ts, updatedAt: ts,
    };
    await store.payrollPeriods.insertMany([period]);
    const saved = await store.payrollPeriods.get(period.id);
    if (!saved || saved.createdAt !== ts) return res.status(409).json({ error: 'PERIOD_OVERLAP' });
    await audit(store, { ...actor(req), action: 'payroll.period_create', resource: period.id, outcome: 'success', after: { start: b.start, end: b.end, kind: p.data.kind } });
    res.json({ period });
  }));

  /** People who belonged to the period (left inside it included), without anyone whose data was erased. */
  async function peopleOf(store: Store, period: Pick<PayrollPeriod, 'start' | 'end'>) {
    const all = await store.employees.find({ restaurantId: RID }, { orderBy: 'name', limit: 500 });
    return all.filter((e) => !e.erasedAt && e.startDate <= period.end && (!e.endDate || e.endDate >= period.start));
  }

  /** Hours from the clock, classified with the labor values of each day, and scheduled shifts nobody clocked. */
  async function hoursOf(store: Store, period: PayrollPeriod, employeeIds: string[]) {
    const sets = await staff.laborParamsOf(store);
    const from = mondayOf(period.start);
    const holidays = await staff.holidaysFor(store, staff.yearsBetween(from, period.end));
    const startUtc = new Date(localToUtc(from, '00:00')).toISOString();
    const endUtc = new Date(localToUtc(addDaysIso(period.end, 1), '00:00')).toISOString();
    const entries = (await store.timeEntries.find({ restaurantId: RID, clockIn: { gte: startUtc, lte: endUtc } }, { orderBy: 'clockIn', limit: 20000 })).filter((e) => !e.voided && e.clockIn < endUtc);
    const shifts = await store.shifts.find({ restaurantId: RID, status: 'scheduled', date: { gte: period.start, lte: period.end } }, { limit: 5000 });
    const usedLabor = new Map<string, { id: string; validFrom: string; values: any }>();
    const out = new Map<string, { hours: { values: any; buckets: Buckets }[]; daysWithWork: number; open: number; absences: { shiftId: string; date: string; minutes: number }[] }>();
    for (const id of employeeIds) {
      const mineEntries = entries.filter((e) => e.employeeId === id);
      const closed = mineEntries.filter((e) => e.clockOut);
      const c = classifyHours(closed.map((e) => ({ id: e.id, clockIn: e.clockIn, clockOut: e.clockOut })), sets, holidays);
      const groups = new Map<string, { values: any; buckets: Buckets }>();
      const days = new Set<string>();
      for (const e of closed) {
        const date = localParts(Date.parse(e.clockIn)).date;
        if (date < period.start || date > period.end) continue;
        const set = [...sets].filter((s) => s.validFrom <= date).sort((a, b) => (a.validFrom < b.validFrom ? 1 : -1))[0];
        if (!set) continue;
        usedLabor.set(set.id, { id: set.id, validFrom: set.validFrom, values: set.values });
        const g = groups.get(set.id) || { values: set.values, buckets: emptyBuckets() };
        for (const b of HOUR_BUCKETS) g.buckets[b] += c.byEntry[e.id]?.[b] || 0;
        groups.set(set.id, g);
        days.add(date);
      }
      const workedDates = new Set(mineEntries.map((e) => localParts(Date.parse(e.clockIn)).date));
      const absences = shifts
        .filter((s) => s.employeeId === id && s.date <= today() && !workedDates.has(s.date) && !period.excusedShiftIds.includes(s.id))
        .map((s) => ({ shiftId: s.id, date: s.date, minutes: s.minutes }));
      out.set(id, { hours: [...groups.values()], daysWithWork: days.size, open: mineEntries.filter((e) => !e.clockOut && localParts(Date.parse(e.clockIn)).date >= period.start).length, absences });
    }
    return { byEmployee: out, labor: [...usedLabor.values()] };
  }

  async function payOf(store: Store, e: Employee) {
    const s = await decryptJson<EmployeeSensitive>(store, e.sensitive);
    return s ? { payKind: s.payKind, salaryMinor: s.salaryMinor, hourlyMinor: s.hourlyMinor, arlRiskLevel: s.arlRiskLevel } : null;
  }

  api.get('/admin/payroll/periods/:id', perm('payroll:manage'), h(async (req, res) => {
    const store = await S();
    const period = await store.payrollPeriods.get(req.params.id);
    if (!mine(period)) return res.status(404).json({ error: 'PERIOD_NOT_FOUND' });
    const people = await peopleOf(store, period);
    const novelties = await store.payrollNovelties.find({ restaurantId: RID, periodId: period.id }, { orderBy: 'createdAt', limit: 1000 });
    const shifts = await store.shifts.find({ restaurantId: RID, status: 'scheduled', date: { gte: period.start, lte: period.end } }, { limit: 5000 });
    const { byEmployee } = await hoursOf(store, period, people.map((p) => p.id));
    const absences = people.flatMap((p) => (byEmployee.get(p.id)?.absences || []).map((a) => ({ ...a, employeeId: p.id })));
    const excused = shifts.filter((s) => period.excusedShiftIds.includes(s.id)).map((s) => ({ shiftId: s.id, employeeId: s.employeeId, date: s.date, minutes: s.minutes }));
    const settings = await settingsOf(store);
    res.json({ period, novelties, employees: people.map(staff.employeeView), absences, excused, settings, provider: getPayrollProvider()?.name || null, compare: compare(period) });
  }));

  const noveltySchema = z.object({
    employeeId: z.string().max(40),
    kind: z.enum(NOVELTY_KINDS),
    days: z.number().min(0.5).max(31).optional(),
    startDate: DATE.nullable().optional(),
    amountMinor: z.number().int().min(1).max(100_000_000).optional(),
    salary: z.boolean().optional(),
    support: z.string().trim().min(3).max(160),
    description: z.string().trim().max(160).optional(),
  });

  async function editable(store: Store, id: string, q?: any) {
    const period = q ? await store.payrollPeriods.getForUpdate(id, q) : await store.payrollPeriods.get(id);
    if (!mine(period)) return { error: 404 as const, code: 'PERIOD_NOT_FOUND' };
    if (period.status !== 'open' && period.status !== 'prenomina') return { error: 409 as const, code: 'PERIOD_LOCKED' };
    return { period };
  }

  api.post('/admin/payroll/periods/:id/novelties', perm('payroll:manage'), h(async (req, res) => {
    const store = await S();
    const p = noveltySchema.safeParse(req.body);
    if (!p.success) return res.status(400).json({ error: 'INVALID_NOVELTY' });
    const d = p.data;
    const isDays = DAY_KINDS.includes(d.kind);
    if (isDays ? !d.days : !d.amountMinor) return res.status(400).json({ error: 'INVALID_NOVELTY' });
    const r = await editable(store, req.params.id);
    if ('error' in r) return res.status(r.error!).json({ error: r.code });
    const emp = await store.employees.get(d.employeeId);
    if (!mine(emp) || emp.erasedAt) return res.status(404).json({ error: 'EMPLOYEE_NOT_FOUND' });
    if (d.startDate && (d.startDate < r.period.start || d.startDate > r.period.end)) return res.status(400).json({ error: 'OUTSIDE_PERIOD' });
    const doc = {
      restaurantId: RID, id: `nov_${crypto.randomUUID().slice(0, 12)}`, periodId: r.period.id, employeeId: emp.id, kind: d.kind,
      days: isDays ? d.days : undefined, startDate: d.startDate || null, amountMinor: isDays ? undefined : d.amountMinor, salary: d.kind === 'bonus' ? Boolean(d.salary) : undefined,
      support: d.support, description: d.description, createdBy: req.auth!.userId, createdAt: now(),
    };
    await store.payrollNovelties.create(doc);
    await store.payrollPeriods.update(r.period.id, { dirty: true, updatedAt: now() });
    await audit(store, { ...actor(req), action: 'payroll.novelty_add', resource: doc.id, outcome: 'success', after: { periodId: r.period.id, employeeId: emp.id, kind: d.kind, days: doc.days, amountMinor: doc.amountMinor, support: d.support } });
    res.json({ novelty: doc });
  }));

  api.delete('/admin/payroll/novelties/:id', perm('payroll:manage'), h(async (req, res) => {
    const store = await S();
    const n = await store.payrollNovelties.get(req.params.id);
    if (!mine(n)) return res.status(404).json({ error: 'NOVELTY_NOT_FOUND' });
    const r = await editable(store, n.periodId);
    if ('error' in r) return res.status(r.error!).json({ error: r.code });
    await store.payrollNovelties.delete(n.id);
    await store.payrollPeriods.update(r.period.id, { dirty: true, updatedAt: now() });
    await audit(store, { ...actor(req), action: 'payroll.novelty_delete', resource: n.id, outcome: 'success', before: { employeeId: n.employeeId, kind: n.kind, days: n.days, amountMinor: n.amountMinor, support: n.support } });
    res.json({ ok: true });
  }));

  /** A scheduled shift with no clocking that was justified (permission, shift moved without updating the schedule...). */
  api.post('/admin/payroll/periods/:id/excuse', perm('payroll:manage'), h(async (req, res) => {
    const store = await S();
    const p = z.object({ shiftId: z.string().max(40), excused: z.boolean(), reason: REASON }).safeParse(req.body);
    if (!p.success) return res.status(400).json({ error: 'REASON_REQUIRED' });
    const r = await editable(store, req.params.id);
    if ('error' in r) return res.status(r.error!).json({ error: r.code });
    const set = new Set(r.period.excusedShiftIds);
    if (p.data.excused) set.add(p.data.shiftId);
    else set.delete(p.data.shiftId);
    await store.payrollPeriods.update(r.period.id, { excusedShiftIds: [...set], dirty: true, updatedAt: now() });
    await audit(store, { ...actor(req), action: 'payroll.absence_excuse', resource: p.data.shiftId, outcome: 'success', details: { periodId: r.period.id, excused: p.data.excused, reason: p.data.reason } });
    res.json({ ok: true });
  }));

  const transition = (period: PayrollPeriod, to: PayrollPeriodStatus, by: string, reason?: string) => [...period.history, { at: now(), by, from: period.status, to, ...(reason ? { reason } : {}) }];

  /** The pre-payroll of a period, without saving anything. Throws PiiKeyMissing without the encryption key. */
  async function computeResults(store: Store, period: PayrollPeriod) {
    const sets = await payrollParamsOf(store);
    const set = setAt(sets, period.start);
    const midChange = sets.find((s) => s.validFrom > period.start && s.validFrom <= period.end);
    const people = await peopleOf(store, period);
    const novelties = await store.payrollNovelties.find({ restaurantId: RID, periodId: period.id }, { limit: 1000 });
    const { byEmployee, labor } = await hoursOf(store, period, people.map((p) => p.id));
    const results: PayResult[] = [];
    for (const e of people) {
      const hrs = byEmployee.get(e.id)!;
      const result = computePayroll({
        employee: { id: e.id, name: e.name, contractType: e.contractType, startDate: e.startDate, endDate: e.endDate },
        pay: await payOf(store, e), period: { start: period.start, end: period.end }, hours: hrs.hours, daysWithWork: hrs.daysWithWork,
        novelties: novelties.filter((n) => n.employeeId === e.id), absences: hrs.absences,
      }, set?.values ?? null);
      if (hrs.open) result.notes.push(`${hrs.open} registro(s) sin salida no se cuentan: corrígelos en Asistencia.`);
      if (midChange) result.notes.push(`Los valores de nómina cambian el ${midChange.validFrom}, dentro del periodo: se usaron los vigentes al inicio. Revisar con el contador.`);
      results.push(result);
    }
    return { results, set, labor };
  }

  api.post('/admin/payroll/periods/:id/calculate', perm('payroll:manage'), h(async (req, res) => {
    const store = await S();
    const r = await editable(store, req.params.id);
    if ('error' in r) return res.status(r.error!).json({ error: r.code });
    const period = r.period;
    let computed;
    try {
      computed = await computeResults(store, period);
    } catch (err) {
      if (err instanceof PiiKeyMissing) return res.status(503).json({ error: 'PII_KEY_MISSING' });
      throw err;
    }
    const { results, set, labor } = computed;
    const ts = now();
    const updated = await store.payrollPeriods.update(period.id, {
      status: 'prenomina', dirty: false, results, calculatedAt: ts, calculatedBy: req.auth!.userId,
      paramsUsed: { payroll: set ? { id: set.id, validFrom: set.validFrom, values: set.values, source: set.source } : null, labor },
      history: period.status === 'prenomina' ? period.history : transition(period, 'prenomina', req.auth!.userId), updatedAt: ts,
    });
    const missing = [...new Set(results.flatMap((x) => x.missing))];
    await audit(store, { ...actor(req), action: 'payroll.calculate', resource: period.id, outcome: 'success', details: { people: results.length, paramsId: set?.id || null, missing } });
    res.json({ period: updated, missing });
  }));

  api.post('/admin/payroll/periods/:id/approve', perm('payroll:approve'), h(async (req, res) => {
    const store = await S();
    const r = await store.tx(async (q) => {
      const period = await store.payrollPeriods.getForUpdate(req.params.id, q);
      if (!mine(period)) return { code: 404, error: 'PERIOD_NOT_FOUND' } as const;
      if (period.status !== 'prenomina') return { code: 409, error: 'NOT_CALCULATED' } as const;
      if (period.dirty) return { code: 409, error: 'RECALCULATE' } as const;
      const missing = [...new Set(period.results.flatMap((x) => x.missing))];
      if (missing.length) return { code: 409, error: 'MISSING_VALUES', missing } as const;
      const ts = now();
      const updated = await store.payrollPeriods.update(period.id, { status: 'approved', approvedAt: ts, approvedBy: req.auth!.userId, history: transition(period, 'approved', req.auth!.userId), updatedAt: ts }, q);
      return { code: 200, period: updated } as const;
    });
    if (r.code !== 200) return res.status(r.code).json({ error: r.error, ...('missing' in r ? { missing: r.missing } : {}) });
    await audit(store, { ...actor(req), action: 'payroll.approve', resource: r.period.id, outcome: 'success', details: { netMinor: r.period.results.reduce((a, x) => a + x.totals.netMinor, 0) } });
    res.json({ period: r.period });
  }));

  /** Any change after approval reopens the period, with its reason. A transmitted period reopens to send an adjustment note. */
  api.post('/admin/payroll/periods/:id/reopen', perm('payroll:approve'), h(async (req, res) => {
    const store = await S();
    const p = z.object({ reason: REASON }).safeParse(req.body);
    if (!p.success) return res.status(400).json({ error: 'REASON_REQUIRED' });
    const r = await store.tx(async (q) => {
      const period = await store.payrollPeriods.getForUpdate(req.params.id, q);
      if (!mine(period)) return { code: 404, error: 'PERIOD_NOT_FOUND' } as const;
      if (!CLOSED.includes(period.status)) return { code: 409, error: 'NOT_CLOSED' } as const;
      const updated = await store.payrollPeriods.update(period.id, {
        status: 'open', dirty: true, adjusting: period.status === 'transmitted' || period.adjusting, approvedAt: null, approvedBy: null,
        history: transition(period, 'open', req.auth!.userId, p.data.reason), updatedAt: now(),
      }, q);
      return { code: 200, period: updated, from: period.status } as const;
    });
    if (r.code !== 200) return res.status(r.code).json({ error: r.error });
    await audit(store, { ...actor(req), action: 'payroll.reopen', resource: r.period.id, outcome: 'success', before: { status: r.from }, after: { status: 'open' }, details: { reason: p.data.reason } });
    res.json({ period: r.period });
  }));

  api.post('/admin/payroll/periods/:id/pay', perm('payroll:approve'), h(async (req, res) => {
    const store = await S();
    const p = z.object({ date: DATE, method: z.enum(PAYMENT_METHODS), reference: z.string().trim().min(2).max(80) }).safeParse(req.body);
    if (!p.success) return res.status(400).json({ error: 'INVALID_PAYMENT' });
    const r = await store.tx(async (q) => {
      const period = await store.payrollPeriods.getForUpdate(req.params.id, q);
      if (!mine(period)) return { code: 404, error: 'PERIOD_NOT_FOUND' } as const;
      if (period.status !== 'approved') return { code: 409, error: 'NOT_APPROVED' } as const;
      const ts = now();
      const updated = await store.payrollPeriods.update(period.id, { status: 'paid', payment: { ...p.data, by: req.auth!.userId, at: ts }, history: transition(period, 'paid', req.auth!.userId), updatedAt: ts }, q);
      return { code: 200, period: updated } as const;
    });
    if (r.code !== 200) return res.status(r.code).json({ error: r.error });
    await audit(store, { ...actor(req), action: 'payroll.pay', resource: r.period.id, outcome: 'success', after: { date: p.data.date, method: p.data.method, reference: p.data.reference } });
    res.json({ period: r.period });
  }));

  /** Sends the approved payroll to the electronic payroll provider. Provider down = try again later; nothing changes. */
  api.post('/admin/payroll/periods/:id/transmit', perm('payroll:approve'), h(async (req, res) => {
    const store = await S();
    const provider = getPayrollProvider();
    if (!provider) return res.status(409).json({ error: 'NO_PROVIDER' });
    const period = await store.payrollPeriods.get(req.params.id);
    if (!mine(period)) return res.status(404).json({ error: 'PERIOD_NOT_FOUND' });
    const ready = period.status === 'paid' || (period.adjusting && period.status === 'approved');
    if (!ready) return res.status(409).json({ error: 'NOT_PAID' });
    const people = period.results.filter((x) => !x.excluded);
    const adjusts = period.adjusting && period.provider?.externalId ? { externalId: period.provider.adjustments.at(-1)?.externalId || period.provider.externalId, reason: [...period.history].reverse().find((x) => x.reason)?.reason || 'Ajuste' } : undefined;
    let result;
    try {
      result = await provider.submit({
        idempotencyKey: `${period.id}:${period.history.length}`, period: { start: period.start, end: period.end }, adjusts,
        employees: people.map((x) => ({ employeeId: x.employeeId, name: x.name, earningsMinor: x.totals.earningsMinor, deductionsMinor: x.totals.deductionsMinor, netMinor: x.totals.netMinor, lines: x.lines.filter((l) => l.group === 'earning' || l.group === 'deduction').map((l) => ({ code: l.code, amountMinor: l.amountMinor })) })),
      });
    } catch {
      await audit(store, { ...actor(req), action: 'payroll.transmit', resource: period.id, outcome: 'failure', details: { provider: provider.name, error: 'PROVIDER_UNAVAILABLE' } });
      return res.status(503).json({ error: 'PROVIDER_UNAVAILABLE' });
    }
    const ts = now();
    const accepted = result.status !== 'rejected';
    const prov = adjusts && period.provider
      ? { ...period.provider, adjustments: [...period.provider.adjustments, { at: ts, externalId: result.externalId || null, status: result.status, reason: adjusts.reason }] }
      : { name: provider.name, externalId: result.externalId || null, status: result.status, at: ts, rejectReason: result.rejectReason, adjustments: [] };
    const updated = await store.payrollPeriods.update(period.id, {
      provider: prov, ...(accepted ? { status: 'transmitted' as const, adjusting: false, history: transition(period, 'transmitted', req.auth!.userId) } : {}), updatedAt: ts,
    });
    await audit(store, { ...actor(req), action: adjusts ? 'payroll.adjust' : 'payroll.transmit', resource: period.id, outcome: accepted ? 'success' : 'failure', details: { provider: provider.name, status: result.status, externalId: result.externalId || null, rejectReason: result.rejectReason } });
    res.status(accepted ? 200 : 422).json({ period: updated, result });
  }));

  // ---------------------------------------------------------------- Exports: bank list, PILA summary, payslips
  async function sensitiveOf(store: Store, ids: string[]) {
    const map = new Map<string, EmployeeSensitive | null>();
    for (const id of ids) {
      const e = await store.employees.get(id);
      map.set(id, mine(e) ? await decryptJson<EmployeeSensitive>(store, e.sensitive) : null);
    }
    return map;
  }
  const masked = (s?: string) => {
    const d = String(s || '').replace(/\D/g, '');
    return d ? `••••${d.slice(-4)}` : '';
  };
  const pesos = (minor: number) => String(Math.round(minor));
  /** How each person gets paid, from their staff file: a Nequi/Daviplata/bank account, or cash when there is none. */
  const methodOf = (s?: EmployeeSensitive | null): 'nequi' | 'daviplata' | 'transfer' | 'cash' =>
    !String(s?.accountNumber || '').replace(/\D/g, '') ? 'cash' : s!.accountType === 'nequi' ? 'nequi' : s!.accountType === 'daviplata' ? 'daviplata' : 'transfer';
  const METHOD_LABEL: Record<string, string> = { nequi: 'Nequi', daviplata: 'Daviplata', transfer: 'Cuenta bancaria', cash: 'Efectivo' };

  /** Who gets paid how: Nequi (or another account) or cash, with a blank to sign for cash. Accounts stay masked (Ley 1581). */
  api.get('/admin/payroll/periods/:id/bank.csv', perm('payroll:approve'), h(async (req, res) => {
    const store = await S();
    const period = await store.payrollPeriods.get(req.params.id);
    if (!mine(period)) return res.status(404).json({ error: 'PERIOD_NOT_FOUND' });
    if (!CLOSED.includes(period.status)) return res.status(409).json({ error: 'NOT_APPROVED' });
    let sens;
    try {
      sens = await sensitiveOf(store, period.results.map((r) => r.employeeId));
    } catch (err) {
      if (err instanceof PiiKeyMissing) return res.status(503).json({ error: 'PII_KEY_MISSING' });
      throw err;
    }
    const rows = period.results.filter((r) => !r.excluded && r.totals.netMinor > 0).map((r) => {
      const s = sens.get(r.employeeId);
      const method = methodOf(s);
      return { name: r.name, method: METHOD_LABEL[method], bank: method === 'transfer' ? s?.bank || '' : '', account: masked(s?.accountNumber), amount: pesos(r.totals.netMinor), reference: `Nomina ${period.start} a ${period.end}`, signature: '' };
    });
    const csv = exportToCsv(rows, [
      { key: 'name', header: 'Persona' }, { key: 'method', header: 'Forma de pago' }, { key: 'bank', header: 'Banco' },
      { key: 'account', header: 'Nequi / cuenta (últimos 4)' }, { key: 'amount', header: 'Valor (COP)' }, { key: 'reference', header: 'Referencia' },
      { key: 'signature', header: 'Firma de recibido (efectivo)' },
    ]);
    await audit(store, { ...actor(req), action: 'payroll.export_bank', resource: period.id, outcome: 'success', details: { rows: rows.length } });
    res.set('Content-Type', 'text/csv; charset=utf-8').set('Content-Disposition', `attachment; filename="pagos-${period.start}.csv"`).set('Cache-Control', 'no-store').send('﻿' + csv);
  }));

  /** Summary for the PILA operator. It is not the operator's official flat file: the operator builds and files it. */
  api.get('/admin/payroll/periods/:id/pila.csv', perm('payroll:approve'), h(async (req, res) => {
    const store = await S();
    const period = await store.payrollPeriods.get(req.params.id);
    if (!mine(period)) return res.status(404).json({ error: 'PERIOD_NOT_FOUND' });
    if (!CLOSED.includes(period.status)) return res.status(409).json({ error: 'NOT_APPROVED' });
    let sens;
    try {
      sens = await sensitiveOf(store, period.results.map((r) => r.employeeId));
    } catch (err) {
      if (err instanceof PiiKeyMissing) return res.status(503).json({ error: 'PII_KEY_MISSING' });
      throw err;
    }
    const amount = (r: PayResult, ...codes: string[]) => pesos(r.lines.filter((l) => codes.includes(l.code)).reduce((a, l) => a + l.amountMinor, 0));
    const rows = period.results.filter((r) => !r.excluded).map((r) => {
      const s = sens.get(r.employeeId);
      return {
        name: r.name, doc: `${s?.docType || ''} ${masked(s?.docNumber)}`.trim(), days: r.activeDays, ibc: pesos(r.ibcMinor),
        eps: s?.eps || '', health: amount(r, 'HEALTH', 'HEALTH_ER'), pensionFund: s?.pensionFund || '', pension: amount(r, 'PENSION', 'PENSION_ER'), solidarity: amount(r, 'SOLIDARITY'),
        arl: s?.arl || '', arlLevel: s?.arlRiskLevel || 1, arlValue: amount(r, 'ARL'), ccf: s?.ccf || '', ccfValue: amount(r, 'CCF'), sena: amount(r, 'SENA'), icbf: amount(r, 'ICBF'),
      };
    });
    const csv = exportToCsv(rows, [
      { key: 'name', header: 'Persona' }, { key: 'doc', header: 'Documento' }, { key: 'days', header: 'Días' }, { key: 'ibc', header: 'IBC' },
      { key: 'eps', header: 'EPS' }, { key: 'health', header: 'Salud total' }, { key: 'pensionFund', header: 'Fondo de pensiones' }, { key: 'pension', header: 'Pensión total' },
      { key: 'solidarity', header: 'Fondo de solidaridad' }, { key: 'arl', header: 'ARL' }, { key: 'arlLevel', header: 'Nivel de riesgo' }, { key: 'arlValue', header: 'ARL valor' },
      { key: 'ccf', header: 'Caja de compensación' }, { key: 'ccfValue', header: 'Caja valor' }, { key: 'sena', header: 'SENA' }, { key: 'icbf', header: 'ICBF' },
    ]);
    await audit(store, { ...actor(req), action: 'payroll.export_pila', resource: period.id, outcome: 'success', details: { rows: rows.length } });
    res.set('Content-Type', 'text/csv; charset=utf-8').set('Content-Disposition', `attachment; filename="pila-resumen-${period.start}.csv"`).set('Cache-Control', 'no-store').send('﻿' + csv);
  }));

  async function sendPayslip(res: Response, store: Store, period: PayrollPeriod, employeeId: string) {
    const result = period.results.find((r) => r.employeeId === employeeId && !r.excluded && !r.missing.length);
    if (!result) return res.status(404).json({ error: 'PAYSLIP_NOT_FOUND' });
    const e = await store.employees.get(employeeId);
    const view = mine(e) ? staff.employeeView(e) : null;
    const settings = await settingsOf(store);
    // The person's own way of being paid; without the encryption key we fall back to what the period says.
    let own: ReturnType<typeof methodOf> | null = null;
    try {
      if (mine(e)) own = methodOf(await decryptJson<EmployeeSensitive>(store, e.sensitive));
    } catch (err) {
      if (!(err instanceof PiiKeyMissing)) throw err;
    }
    const method = period.payment && period.payment.method !== 'mixed' ? period.payment.method : own || period.payment?.method || null;
    const pdf = await payslipPdf({
      restaurantName: 'Kaonashi', period: { start: period.start, end: period.end, status: period.status },
      employee: { name: result.name, position: view?.position || '', doc: view?.doc || null }, result,
      payment: period.payment ? { date: period.payment.date, method: method! } : null,
      cashReceipt: method === 'cash',
      trial: settings.mode === 'parallel', draft: !CLOSED.includes(period.status),
    });
    res.set('Content-Type', 'application/pdf').set('Content-Disposition', `inline; filename="comprobante-${period.start}.pdf"`).set('Cache-Control', 'private, no-store').send(Buffer.from(pdf));
  }

  api.get('/admin/payroll/periods/:id/payslips/:employeeId.pdf', perm('payroll:manage'), h(async (req, res) => {
    const store = await S();
    const period = await store.payrollPeriods.get(req.params.id);
    if (!mine(period)) return res.status(404).json({ error: 'PERIOD_NOT_FOUND' });
    await sendPayslip(res, store, period, req.params.employeeId);
  }));

  // ---------------------------------------------------------------- Parallel trial with the accountant
  function compare(period: PayrollPeriod) {
    const rows: { employeeId: string; name: string; code: string; label: string; oursMinor: number; theirsMinor: number | null; diffMinor: number | null; note: string }[] = [];
    let compared = false;
    let allClear = true;
    for (const r of period.results.filter((x) => !x.excluded)) {
      const theirs = period.parallel[r.employeeId] || {};
      if (Object.keys(theirs).length) compared = true;
      const ours = new Map<string, { label: string; amount: number }>();
      for (const l of r.lines.filter((x) => x.group === 'earning' || x.group === 'deduction')) {
        const prev = ours.get(l.code);
        ours.set(l.code, { label: l.label, amount: (prev?.amount || 0) + l.amountMinor });
      }
      ours.set('NET', { label: 'Neto a pagar', amount: r.totals.netMinor });
      for (const code of new Set([...ours.keys(), ...Object.keys(theirs)])) {
        const o = ours.get(code);
        const t = theirs[code] ?? null;
        const diff = t === null ? null : (o?.amount || 0) - t;
        const note = period.parallelNotes[`${r.employeeId}:${code}`] || '';
        if (t === null || (diff !== 0 && !note.trim())) allClear = false;
        rows.push({ employeeId: r.employeeId, name: r.name, code, label: o?.label || code, oursMinor: o?.amount || 0, theirsMinor: t, diffMinor: diff, note });
      }
    }
    return { rows, compared, allClear: compared && allClear };
  }

  api.put('/admin/payroll/periods/:id/parallel', perm('payroll:manage'), h(async (req, res) => {
    const store = await S();
    const p = z.object({ employeeId: z.string().max(40), values: z.record(z.string().regex(/^[A-Z_]{2,30}$/), z.number().int().min(-1_000_000_000).max(1_000_000_000)) }).safeParse(req.body);
    if (!p.success) return res.status(400).json({ error: 'INVALID_PARALLEL' });
    const period = await store.payrollPeriods.get(req.params.id);
    if (!mine(period)) return res.status(404).json({ error: 'PERIOD_NOT_FOUND' });
    if (!period.results.some((r) => r.employeeId === p.data.employeeId)) return res.status(404).json({ error: 'EMPLOYEE_NOT_FOUND' });
    const updated = await store.payrollPeriods.update(period.id, { parallel: { ...period.parallel, [p.data.employeeId]: p.data.values }, updatedAt: now() });
    await audit(store, { ...actor(req), action: 'payroll.parallel_values', resource: period.id, outcome: 'success', details: { employeeId: p.data.employeeId, codes: Object.keys(p.data.values) } });
    res.json({ compare: compare(updated) });
  }));

  api.put('/admin/payroll/periods/:id/parallel-note', perm('payroll:manage'), h(async (req, res) => {
    const store = await S();
    const p = z.object({ key: z.string().regex(/^[A-Za-z0-9_-]{1,40}:[A-Z_]{2,30}$/), note: z.string().trim().max(300) }).safeParse(req.body);
    if (!p.success) return res.status(400).json({ error: 'INVALID_NOTE' });
    const period = await store.payrollPeriods.get(req.params.id);
    if (!mine(period)) return res.status(404).json({ error: 'PERIOD_NOT_FOUND' });
    const updated = await store.payrollPeriods.update(period.id, { parallelNotes: { ...period.parallelNotes, [p.data.key]: p.data.note }, updatedAt: now() });
    await audit(store, { ...actor(req), action: 'payroll.parallel_note', resource: period.id, outcome: 'success', details: { key: p.data.key } });
    res.json({ compare: compare(updated) });
  }));

  // ---------------------------------------------------------------- Termination draft (for the accountant)
  api.get('/admin/payroll/terminations', perm('payroll:manage'), h(async (_req, res) => {
    const store = await S();
    res.json({ drafts: await store.terminationDrafts.find({ restaurantId: RID }, { orderBy: 'createdAt', desc: true, limit: 100 }) });
  }));

  api.post('/admin/payroll/terminations', perm('payroll:manage'), h(async (req, res) => {
    const store = await S();
    const p = z.object({
      employeeId: z.string().max(40), endDate: DATE, reason: z.enum(TERMINATION_REASONS), paidThrough: DATE,
      vacationDaysTaken: z.number().min(0).max(1000), primaPaidThisSemesterMinor: MONEY.optional(), contractEndDate: DATE.nullable().optional(),
    }).safeParse(req.body);
    if (!p.success) return res.status(400).json({ error: 'INVALID_TERMINATION' });
    const e = await store.employees.get(p.data.employeeId);
    if (!mine(e) || e.erasedAt) return res.status(404).json({ error: 'EMPLOYEE_NOT_FOUND' });
    if (p.data.endDate < e.startDate) return res.status(400).json({ error: 'INVALID_TERMINATION' });
    let pay;
    try {
      pay = await payOf(store, e);
    } catch (err) {
      if (err instanceof PiiKeyMissing) return res.status(503).json({ error: 'PII_KEY_MISSING' });
      throw err;
    }
    const set = setAt(await payrollParamsOf(store), p.data.endDate);
    const result = computeTermination({ ...p.data, employee: { id: e.id, name: e.name, contractType: e.contractType, startDate: e.startDate }, pay }, set?.values ?? null);
    const draft = { restaurantId: RID, id: `trm_${crypto.randomUUID().slice(0, 12)}`, employeeId: e.id, input: p.data, result, paramsUsed: set ? { id: set.id, validFrom: set.validFrom } : null, createdBy: req.auth!.userId, createdAt: now() };
    await store.terminationDrafts.create(draft);
    await audit(store, { ...actor(req), action: 'payroll.termination_draft', resource: draft.id, outcome: 'success', details: { employeeId: e.id, reason: p.data.reason, totalMinor: result.totalMinor } });
    res.json({ draft });
  }));

  // ---------------------------------------------------------------- Each employee's own access
  const portalSecret = () => crypto.createHash('sha256').update(`employee-portal|${getEnv().SESSION_SECRET}`).digest();
  const portalMac = (id: string, exp: number, codeHash: string) => crypto.createHmac('sha256', portalSecret()).update(`${id}|${exp}|${codeHash.slice(0, 16)}`).digest('base64url');

  /** A personal code for the employee, shown once. With their PIN it opens their payslips; a new code ends old sessions. */
  api.post('/admin/staff/:id/portal-code', perm('payroll:manage'), h(async (req, res) => {
    const store = await S();
    const e = await store.employees.get(req.params.id);
    if (!mine(e) || e.erasedAt) return res.status(404).json({ error: 'EMPLOYEE_NOT_FOUND' });
    const bytes = crypto.randomBytes(10);
    const raw = Array.from(bytes, (b) => PORTAL_ALPHABET[b % PORTAL_ALPHABET.length]).join('');
    const code = `${raw.slice(0, 5)}-${raw.slice(5)}`;
    await store.employees.update(e.id, { portalCodeHash: hashCode(code), updatedAt: now() });
    await audit(store, { ...actor(req), action: 'payroll.portal_code', resource: e.id, outcome: 'success' });
    res.set('Cache-Control', 'no-store').json({ code, hasPin: Boolean(e.pinHash) });
  }));

  async function employeeOfRequest(store: Store, req: Request): Promise<Employee | null> {
    const raw = (req as any).cookies?.[getCookieName('employee')] || parseCookie(req.headers.cookie, getCookieName('employee'));
    if (!raw || typeof raw !== 'string') return null;
    const [id, expS, mac] = raw.split('.');
    const exp = Number(expS);
    if (!id || !mac || !Number.isFinite(exp) || exp < Date.now()) return null;
    const e = await store.employees.get(id);
    if (!mine(e) || e.erasedAt || !e.portalCodeHash) return null;
    const a = Buffer.from(mac);
    const b = Buffer.from(portalMac(id, exp, e.portalCodeHash));
    return a.length === b.length && crypto.timingSafeEqual(a, b) ? e : null;
  }

  api.post('/me/login', h(async (req, res) => {
    const store = await S();
    const rl = await rateLimit(store, `me:${ipHashOf(req)}`, 10, 15 * 60_000);
    if (!rl.allowed) return res.status(429).set('Retry-After', String(rl.retryAfterSeconds)).json({ error: 'RATE_LIMITED', retryAfterSeconds: rl.retryAfterSeconds });
    const p = z.object({ code: z.string().max(20), pin: PIN }).safeParse(req.body);
    if (!p.success) return res.status(401).json({ error: 'INVALID_CREDENTIALS' });
    const e = await store.employees.findOne({ restaurantId: RID, portalCodeHash: hashCode(p.data.code) });
    if (!e || e.erasedAt) return res.status(401).json({ error: 'INVALID_CREDENTIALS' });
    const c = await staff.checkPin(store, req, e.id, p.data.pin);
    if (!c.ok) return res.status(c.status === 429 ? 429 : 401).json(c.status === 429 ? c.body : { error: 'INVALID_CREDENTIALS' });
    const exp = Date.now() + 2 * 3600_000;
    setCookie(res, 'employee', `${e.id}.${exp}.${portalMac(e.id, exp, e.portalCodeHash!)}`);
    await audit(store, { actor: `employee:${e.id}`, role: 'employee', action: 'payroll.portal_login', resource: e.id, outcome: 'success', ipHash: ipHashOf(req) });
    res.json({ ok: true });
  }));

  api.post('/me/logout', h(async (_req, res) => {
    clearCookie(res, 'employee');
    res.json({ ok: true });
  }));

  api.get('/me', h(async (req, res) => {
    const store = await S();
    const e = await employeeOfRequest(store, req);
    if (!e) return res.status(401).json({ error: 'NOT_SIGNED_IN' });
    const periods = await store.payrollPeriods.find({ restaurantId: RID, status: { in: CLOSED } }, { orderBy: 'start', desc: true, limit: 60 });
    const payslips = periods
      .map((p) => ({ p, r: p.results.find((r) => r.employeeId === e.id && !r.excluded && !r.missing.length) }))
      .filter((x) => x.r)
      .map(({ p, r }) => ({ periodId: p.id, start: p.start, end: p.end, status: p.status, netMinor: r!.totals.netMinor, paidOn: p.payment?.date || null }));
    res.set('Cache-Control', 'private, no-store').json({ name: e.name, payslips });
  }));

  api.get('/me/payslips/:periodId.pdf', h(async (req, res) => {
    const store = await S();
    const e = await employeeOfRequest(store, req);
    if (!e) return res.status(401).json({ error: 'NOT_SIGNED_IN' });
    const period = await store.payrollPeriods.get(req.params.periodId);
    if (!mine(period) || !CLOSED.includes(period.status)) return res.status(404).json({ error: 'PAYSLIP_NOT_FOUND' });
    await audit(store, { actor: `employee:${e.id}`, role: 'employee', action: 'payroll.payslip_view', resource: period.id, outcome: 'success', ipHash: ipHashOf(req) });
    await sendPayslip(res, store, period, e.id);
  }));

  /**
   * What a payroll period would cost, for the panel. A period already approved, paid or transmitted gives its real
   * figures; any other one is estimated now with the values in force, and nothing is saved.
   */
  return {
    async periodCost(store: Store, start: string, end: string): Promise<{ start: string; end: string; real: boolean; status: PayrollPeriodStatus | 'none'; results: PayResult[]; missing: string[] }> {
      const stored = (await store.payrollPeriods.find({ restaurantId: RID, start }, { limit: 5 })).find((p) => mine(p) && p.end === end);
      if (stored && CLOSED.includes(stored.status)) {
        return { start, end, real: true, status: stored.status, results: stored.results, missing: [] };
      }
      const draft = { id: stored?.id || 'estimate', start, end, excusedShiftIds: stored?.excusedShiftIds || [] } as unknown as PayrollPeriod;
      const { results } = await computeResults(store, draft);
      return { start, end, real: false, status: stored?.status || 'none', results, missing: [...new Set(results.flatMap((x) => x.missing))] };
    },
  };
}
