// KAONASHI — single panel (phase 7): sales, entregas, kitchen, costs and integrations in one place, with a date
// filter and a CSV per section. Every query filters by the restaurant of the server, never one sent by the browser.
import type { Express, NextFunction, Request, Response, Router } from 'express';
import { z } from 'zod';
import type { Store } from './store';
import type { Permission } from '../lib/security/authorize';
import { ROLE_PERMISSIONS } from '../lib/security/authorize';
import type { InventoryMovement, Order, Payment, PayrollPeriod, RestaurantSettings, TimeEntry } from '../lib/types';
import { audit, ipHashOf } from './security';
import { exportToCsv } from '../lib/csv';
import { parseRange, type Range } from './analytics';
import { PiiKeyMissing } from './pii';
import { periodBounds, type PayResult } from '../lib/payroll';
import {
  addDays, allocateLabor, channelOf, dayPartOf, DEFAULT_DAYPARTS, DELIVERY_STAGES, deliveryStages, kitchenMinutes, OFF_PART, share,
  splitByDayPart, stats, type DayPart,
} from '../lib/panel';
import { defaultRestaurantSettings } from '../lib/data/seed-data';
import { getPayrollProvider } from './payroll-provider';

type Handler = (req: Request, res: Response) => Promise<unknown>;
const h = (fn: Handler) => (req: Request, res: Response, next: NextFunction) => fn(req, res).catch(next);

export interface PayrollCostSource {
  periodCost(store: Store, start: string, end: string): Promise<{ start: string; end: string; real: boolean; status: string; results: PayResult[]; missing: string[] }>;
}

interface Deps {
  S: () => Promise<Store>;
  perm: (...p: Permission[]) => any;
  RID: string;
  payroll: PayrollCostSource;
}

/** Orders that count as sales: not cancelled, not refunded, not waiting for an online payment that never came. */
const NOT_SALES = ['cancelled', 'refunded', 'awaiting_payment'];
const CHANNELS = ['web', 'local', 'whatsapp', 'telefono'] as const;
const HHMM = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);

export function registerPanelRoutes(_app: Express, api: Router, { S, perm, RID, payroll }: Deps) {
  const settingsOf = async (store: Store): Promise<RestaurantSettings> => (await store.restaurantSettings.get(RID)) || defaultRestaurantSettings(RID);
  const partsOf = async (store: Store): Promise<DayPart[]> => {
    const s = await settingsOf(store);
    return s.dayparts?.length ? s.dayparts : DEFAULT_DAYPARTS;
  };

  /** Every document of a collection with a timestamp field in [from, to). Always this restaurant's only. */
  async function inRange<T>(store: Store, collection: string, field: string, fromIso: string, toIso: string): Promise<T[]> {
    const rows = await store.sql<{ data: T }>(
      `SELECT data FROM docs WHERE collection = $1 AND data->>'restaurantId' = $2 AND data->>'${field}' >= $3 AND data->>'${field}' < $4
       ORDER BY data->>'${field}' LIMIT 50000`,
      [collection, RID, fromIso, toIso]
    );
    return rows.map((r) => r.data);
  }
  const salesIn = async (store: Store, r: Pick<Range, 'fromIso' | 'toIso'>) =>
    (await inRange<Order>(store, 'orders', 'createdAt', r.fromIso, r.toIso)).filter((o) => !NOT_SALES.includes(o.status));

  /** A section: JSON for the screen, or CSV (audited) with ?format=csv. */
  const section = (
    permission: Permission,
    name: string,
    fn: (store: Store, r: Range, req: Request) => Promise<any>,
    csvOf: (d: any) => { rows: any[]; cols: { key: string; header: string }[] }
  ) =>
    api.get(`/admin/panel/${name}`, perm(permission), h(async (req, res) => {
      const store = await S();
      let r: Range;
      try {
        r = parseRange(req.query);
      } catch {
        return res.status(400).json({ error: 'RANGE_TOO_LARGE' });
      }
      let data;
      try {
        data = await fn(store, r, req);
      } catch (err) {
        if (err instanceof PiiKeyMissing) return res.status(503).json({ error: 'PII_KEY_MISSING' });
        throw err;
      }
      if (req.query.format === 'csv') {
        const { rows, cols } = csvOf(data);
        await audit(store, { actor: req.auth!.userId, role: req.auth!.role, action: 'export.panel', resource: name, outcome: 'success', ipHash: ipHashOf(req), details: { from: r.fromDate, to: r.toDate, rows: rows.length } });
        return res
          .set('Content-Type', 'text/csv; charset=utf-8')
          .set('Content-Disposition', `attachment; filename="kaonashi-${name}-${r.fromDate}-a-${r.toDate}.csv"`)
          .set('Cache-Control', 'no-store')
          .send('﻿' + exportToCsv(rows, cols as any));
      }
      res.set('Cache-Control', 'private, no-store').json({ range: { from: r.fromDate, to: r.toDate }, ...data });
    }));

  // ---------------------------------------------------------------- Turnos (day parts)
  api.get('/admin/panel/dayparts', perm('analytics:sales'), h(async (_req, res) => {
    res.json({ dayparts: await partsOf(await S()), defaults: DEFAULT_DAYPARTS });
  }));
  api.post('/admin/panel/dayparts', perm('settings:manage'), h(async (req, res) => {
    const p = z.object({
      dayparts: z.array(z.object({ id: z.string().regex(/^[a-z0-9_]{1,20}$/), label: z.string().trim().min(1).max(30), start: HHMM, end: HHMM })).min(1).max(6),
    }).safeParse(req.body);
    if (!p.success || p.data.dayparts.some((d) => d.id === OFF_PART) || new Set(p.data.dayparts.map((d) => d.id)).size !== p.data.dayparts.length) {
      return res.status(400).json({ error: 'INVALID_DAYPARTS' });
    }
    // Blocks may not overlap: each minute of the day belongs to one block at most.
    const mins = new Array(2880).fill(0);
    for (const d of p.data.dayparts) {
      const s = +d.start.slice(0, 2) * 60 + +d.start.slice(3);
      let e = +d.end.slice(0, 2) * 60 + +d.end.slice(3);
      if (e <= s) e += 1440;
      for (let m = s; m < e; m++) mins[m % 1440]++;
    }
    if (mins.some((x) => x > 1)) return res.status(400).json({ error: 'DAYPARTS_OVERLAP' });
    const store = await S();
    const before = await settingsOf(store);
    const next: RestaurantSettings = { ...before, dayparts: p.data.dayparts, updatedAt: new Date().toISOString(), updatedBy: req.auth!.userId };
    await store.restaurantSettings.upsert(next);
    await audit(store, { actor: req.auth!.userId, role: req.auth!.role, action: 'settings.dayparts', resource: RID, outcome: 'success', ipHash: ipHashOf(req), before: { dayparts: before.dayparts || DEFAULT_DAYPARTS }, after: { dayparts: p.data.dayparts } });
    res.json({ dayparts: p.data.dayparts });
  }));

  // ---------------------------------------------------------------- Sales
  async function sales(store: Store, r: Range) {
    const parts = await partsOf(store);
    const orders = await salesIn(store, r);
    const rows = new Map<string, { day: string; part: string; channel: string; orders: number; revenueMinor: number }>();
    const by = (map: Map<string, { orders: number; revenueMinor: number }>, k: string, o: Order) => {
      const x = map.get(k) || { orders: 0, revenueMinor: 0 };
      x.orders++;
      x.revenueMinor += o.totalMinor;
      map.set(k, x);
    };
    const byDay = new Map(), byPart = new Map(), byChannel = new Map();
    for (const o of orders) {
      const { date, part } = dayPartOf(o.createdAt, parts);
      const channel = channelOf(o);
      const k = `${date}|${part}|${channel}`;
      const row = rows.get(k) || { day: date, part, channel, orders: 0, revenueMinor: 0 };
      row.orders++;
      row.revenueMinor += o.totalMinor;
      rows.set(k, row);
      by(byDay, date, o);
      by(byPart, part, o);
      by(byChannel, channel, o);
    }
    const list = (m: Map<string, { orders: number; revenueMinor: number }>) =>
      [...m.entries()].map(([key, v]) => ({ key, ...v, avgTicketMinor: v.orders ? Math.round(v.revenueMinor / v.orders) : 0 }));
    // Payment methods: what actually came in, from the tenders (refunds subtract).
    const tenders = await inRange<Payment>(store, 'payments', 'createdAt', r.fromIso, r.toIso);
    const methods = new Map<string, { count: number; amountMinor: number; surchargeMinor: number; tipMinor: number }>();
    for (const t of tenders) {
      const x = methods.get(t.method) || { count: 0, amountMinor: 0, surchargeMinor: 0, tipMinor: 0 };
      const sign = t.kind === 'refund' ? -1 : 1;
      if (t.kind === 'charge') x.count++;
      x.amountMinor += sign * Math.abs(t.amountMinor);
      x.surchargeMinor += sign * Math.abs(t.surchargeMinor || 0);
      x.tipMinor += sign * Math.abs(t.tipMinor || 0);
      methods.set(t.method, x);
    }
    const revenueMinor = orders.reduce((a, o) => a + o.totalMinor, 0);
    return {
      dayparts: parts,
      totals: { orders: orders.length, revenueMinor, avgTicketMinor: orders.length ? Math.round(revenueMinor / orders.length) : 0, unpaid: orders.filter((o) => o.paymentStatus !== 'paid').length },
      byDay: list(byDay).sort((a, b) => (a.key < b.key ? -1 : 1)),
      byPart: list(byPart),
      byChannel: CHANNELS.map((c) => list(byChannel).find((x) => x.key === c) || { key: c, orders: 0, revenueMinor: 0, avgTicketMinor: 0 }),
      paymentMethods: [...methods.entries()].map(([key, v]) => ({ key, ...v, totalMinor: v.amountMinor + v.surchargeMinor + v.tipMinor })).sort((a, b) => b.totalMinor - a.totalMinor),
      rows: [...rows.values()].sort((a, b) => (a.day + a.part + a.channel < b.day + b.part + b.channel ? -1 : 1)),
    };
  }
  section('analytics:sales', 'sales', sales, (d) => ({
    rows: d.rows.map((x: any) => ({ ...x, part: d.dayparts.find((p: DayPart) => p.id === x.part)?.label || 'Fuera de turno', avg: x.orders ? Math.round(x.revenueMinor / x.orders) : 0 })),
    cols: [{ key: 'day', header: 'Dia' }, { key: 'part', header: 'Turno' }, { key: 'channel', header: 'Canal' }, { key: 'orders', header: 'Pedidos' }, { key: 'revenueMinor', header: 'Ventas_COP' }, { key: 'avg', header: 'Ticket_promedio_COP' }],
  }));

  // ---------------------------------------------------------------- Entregas
  async function deliveries(store: Store, r: Range) {
    const orders = (await salesIn(store, r)).filter((o) => o.type === 'delivery' && o.delivery);
    const mode = (m: 'own' | 'uber') => {
      const list = orders.filter((o) => o.delivery!.mode === m);
      return { orders: list.length, feeMinor: list.reduce((a, o) => a + (o.delivery!.feeMinor || 0), 0), distance: stats(list.map((o) => o.delivery!.distanceM)) };
    };
    const stages = Object.fromEntries(DELIVERY_STAGES.map((s) => [s, stats(orders.map((o) => deliveryStages(o)[s]).filter((x): x is number => x !== undefined))]));
    const outcomes: Record<string, number> = { delivered: 0, delivered_late: 0, no_response: 0, open: 0 };
    const resolutions: Record<string, { count: number; refundMinor: number }> = { resend_paid: { count: 0, refundMinor: 0 }, pickup_refund_fee: { count: 0, refundMinor: 0 }, refund_50: { count: 0, refundMinor: 0 }, pending: { count: 0, refundMinor: 0 } };
    const failed = [];
    for (const o of orders) {
      const out = o.delivery!.outcome;
      outcomes[out?.kind || 'open']++;
      if (out?.kind === 'no_response') {
        const k = out.resolution || 'pending';
        resolutions[k].count++;
        resolutions[k].refundMinor += out.refundMinor || 0;
        failed.push({ orderNumber: o.orderNumber, date: o.createdAt, mode: o.delivery!.mode, distanceM: o.delivery!.distanceM, contactAttempts: o.delivery!.contactAttempts.length, resolution: k, refundMinor: out.refundMinor || 0, reason: out.reason || '' });
      }
    }
    return { total: orders.length, own: mode('own'), uber: mode('uber'), stages, outcomes, resolutions, failed };
  }
  section('analytics:sales', 'deliveries', deliveries, (d) => ({
    rows: d.failed,
    cols: [{ key: 'orderNumber', header: 'Pedido' }, { key: 'date', header: 'Fecha' }, { key: 'mode', header: 'Tipo' }, { key: 'distanceM', header: 'Distancia_m' }, { key: 'contactAttempts', header: 'Intentos_de_contacto' }, { key: 'resolution', header: 'Resolucion' }, { key: 'refundMinor', header: 'Reembolso_COP' }, { key: 'reason', header: 'Nota' }],
  }));

  // ---------------------------------------------------------------- Kitchen
  async function kitchen(store: Store, r: Range) {
    const parts = await partsOf(store);
    const orders = await salesIn(store, r);
    const timed = orders.map((o) => ({ o, m: kitchenMinutes(o) })).filter((x): x is { o: Order; m: number } => x.m !== null);
    const group = (key: (o: Order) => string) => {
      const m = new Map<string, number[]>();
      for (const x of timed) m.set(key(x.o), [...(m.get(key(x.o)) || []), x.m]);
      return [...m.entries()].map(([k, v]) => ({ key: k, ...stats(v) }));
    };
    return {
      dayparts: parts,
      overall: stats(timed.map((x) => x.m)),
      untimed: orders.length - timed.length,
      byChannel: group(channelOf),
      byPart: group((o) => dayPartOf(o.createdAt, parts).part),
      byDay: group((o) => dayPartOf(o.createdAt, parts).date).sort((a, b) => (a.key < b.key ? -1 : 1)),
      slowest: timed.sort((a, b) => b.m - a.m).slice(0, 10).map((x) => ({ orderNumber: x.o.orderNumber, date: x.o.createdAt, channel: channelOf(x.o), minutes: Math.round(x.m * 10) / 10, items: x.o.items.reduce((a, i) => a + i.qty, 0) })),
    };
  }
  section('analytics:sales', 'kitchen', kitchen, (d) => ({
    rows: d.byDay,
    cols: [{ key: 'key', header: 'Dia' }, { key: 'n', header: 'Pedidos_medidos' }, { key: 'avg', header: 'Promedio_min' }, { key: 'median', header: 'Mediana_min' }, { key: 'p90', header: 'P90_min' }],
  }));

  // ---------------------------------------------------------------- Costs
  /** Pay periods touching [from, to]: the stored ones where they exist, otherwise biweekly (how Kaonashi pays). */
  async function periodsCovering(store: Store, fromDate: string, toDate: string) {
    const stored = (await store.payrollPeriods.find({ restaurantId: RID, end: { gte: fromDate } }, { orderBy: 'start', limit: 500 })).filter((p) => p.start <= toDate);
    const out: { start: string; end: string }[] = [];
    let d = fromDate;
    while (d <= toDate) {
      const s = stored.find((p: PayrollPeriod) => p.start <= d && p.end >= d);
      const b = s ? { start: s.start, end: s.end } : periodBounds('biweekly', d);
      out.push(b);
      d = addDays(b.end, 1);
    }
    return out;
  }

  async function minutesByEmployee(store: Store, start: string, end: string, parts: DayPart[]) {
    const fromIso = new Date(Date.parse(`${addDays(start, -1)}T05:00:00Z`)).toISOString();
    const toIso = new Date(Date.parse(`${addDays(end, 1)}T05:00:00Z`)).toISOString();
    const entries = (await inRange<TimeEntry>(store, 'timeEntries', 'clockIn', fromIso, toIso)).filter((e) => !e.voided && e.clockOut);
    const out = new Map<string, Map<string, number>>();
    for (const e of entries) {
      const m = out.get(e.employeeId) || new Map<string, number>();
      for (const [k, v] of splitByDayPart(e.clockIn, e.clockOut!, parts)) {
        const date = k.slice(0, 10);
        if (date < start || date > end) continue;
        m.set(k, (m.get(k) || 0) + v);
      }
      out.set(e.employeeId, m);
    }
    return out;
  }

  async function costs(store: Store, r: Range) {
    const parts = await partsOf(store);
    const orders = await salesIn(store, r);
    // Food cost: what left the shelves. Theoretical = recipes of what was sold; real adds waste and count differences.
    const moves = await inRange<InventoryMovement>(store, 'inventoryMovements', 'createdAt', r.fromIso, r.toIso);
    const value = (kinds: string[]) => -moves.filter((m) => kinds.includes(m.kind)).reduce((a, m) => a + (m.valueMinor || 0), 0);
    const foodSalesMinor = orders.reduce((a, o) => a + o.subtotalMinor - (o.discountMinor || 0), 0);
    const theoretical = value(['sale', 'sale_reversal']);
    const waste = value(['waste']);
    const countDiff = value(['count']);
    const food = {
      foodSalesMinor, theoreticalMinor: theoretical, wasteMinor: waste, countDifferenceMinor: countDiff, realMinor: theoretical + waste + countDiff,
      purchasesMinor: -value(['purchase']), counts: moves.filter((m) => m.kind === 'count').length,
      theoreticalPct: share(theoretical, foodSalesMinor), realPct: share(theoretical + waste + countDiff, foodSalesMinor),
    };

    // Staff cost per block: each pay period's cost per person, spread over the blocks they clocked.
    const sales = new Map<string, number>();
    for (const o of orders) {
      const { date, part } = dayPartOf(o.createdAt, parts);
      sales.set(`${date}|${part}`, (sales.get(`${date}|${part}`) || 0) + o.totalMinor);
    }
    const periods = await periodsCovering(store, r.fromDate, r.toDate);
    // The same period is asked for twice (blocks and months): compute it once.
    const cache = new Map<string, ReturnType<PayrollCostSource['periodCost']>>();
    const periodCost = (a: string, b: string) => {
      if (!cache.has(a + b)) cache.set(a + b, payroll.periodCost(store, a, b));
      return cache.get(a + b)!;
    };
    const labor = new Map<string, { costMinor: number; real: boolean }>();
    const missing = new Set<string>();
    let unassignedMinor = 0;
    const periodRows = [];
    for (const p of periods) {
      const pc = await periodCost(p.start, p.end);
      pc.missing.forEach((m) => missing.add(m));
      const priced = pc.results.filter((x) => !x.excluded && !x.missing.length);
      const totalMinor = priced.reduce((a, x) => a + x.totals.employerCostMinor, 0);
      periodRows.push({ start: p.start, end: p.end, real: pc.real, status: pc.status, people: priced.length, unpriced: pc.results.filter((x) => !x.excluded && x.missing.length).length, costMinor: totalMinor });
      const mins = await minutesByEmployee(store, p.start, p.end, parts);
      const alloc = allocateLabor(priced.map((x) => ({ employeeId: x.employeeId, costMinor: x.totals.employerCostMinor })), mins);
      for (const [k, v] of alloc.byKey) {
        const date = k.slice(0, 10);
        if (date < r.fromDate || date > r.toDate) continue;
        const cur = labor.get(k) || { costMinor: 0, real: true };
        labor.set(k, { costMinor: cur.costMinor + v, real: cur.real && pc.real });
      }
      // People with no clocked time: their cost counts for the days of the range inside the period, not for a block.
      const days = (a: string, b: string) => Math.max(0, (Date.parse(b) - Date.parse(a)) / 86400000 + 1);
      const inside = days(p.start > r.fromDate ? p.start : r.fromDate, p.end < r.toDate ? p.end : r.toDate);
      unassignedMinor += (alloc.unassignedMinor * inside) / days(p.start, p.end);
    }
    const keys = [...new Set([...sales.keys(), ...labor.keys()])].sort();
    const blocks = keys.map((k) => {
      const l = labor.get(k);
      const s = sales.get(k) || 0;
      return { day: k.slice(0, 10), part: k.slice(11), salesMinor: s, laborMinor: l ? Math.round(l.costMinor) : 0, real: l ? l.real : null, laborPct: l ? share(l.costMinor, s) : null };
    });
    const byPart = [...parts.map((p) => p.id), OFF_PART].map((id) => {
      const list = blocks.filter((b) => b.part === id);
      const s = list.reduce((a, b) => a + b.salesMinor, 0);
      const l = list.reduce((a, b) => a + b.laborMinor, 0);
      const priced = list.filter((b) => b.real !== null);
      return { key: id, salesMinor: s, laborMinor: l, laborPct: priced.length ? share(l, s) : null, real: priced.length ? priced.every((b) => b.real) : null };
    }).filter((x) => x.salesMinor || x.laborMinor);

    // Month totals: the whole months the range touches, with their sales.
    const months = [...new Set(periods.map((p) => p.start.slice(0, 7)))];
    const monthRows = [];
    for (const m of months) {
      const first = `${m}-01`;
      const last = periodBounds('monthly', first).end;
      const mp = await periodsCovering(store, first, last);
      let cost = 0;
      let real = true;
      for (const p of mp) {
        const pc = await periodCost(p.start, p.end);
        real = real && pc.real;
        cost += pc.results.filter((x) => !x.excluded && !x.missing.length).reduce((a, x) => a + x.totals.employerCostMinor, 0);
      }
      const ms = await salesIn(store, { fromIso: new Date(Date.parse(`${first}T05:00:00Z`)).toISOString(), toIso: new Date(Date.parse(`${addDays(last, 1)}T05:00:00Z`)).toISOString() });
      const salesMinor = ms.reduce((a, o) => a + o.totalMinor, 0);
      monthRows.push({ month: m, payrollMinor: Math.round(cost), salesMinor, pct: share(cost, salesMinor), real });
    }
    return { dayparts: parts, food, labor: { missing: [...missing], unassignedMinor: Math.round(unassignedMinor), periods: periodRows, byPart, blocks }, months: monthRows };
  }
  section('payroll:manage', 'costs', costs, (d) => ({
    rows: d.labor.blocks.map((b: any) => ({ ...b, part: d.dayparts.find((p: DayPart) => p.id === b.part)?.label || 'Fuera de turno', real: b.real === null ? '' : b.real ? 'real' : 'estimado' })),
    cols: [{ key: 'day', header: 'Dia' }, { key: 'part', header: 'Turno' }, { key: 'salesMinor', header: 'Ventas_COP' }, { key: 'laborMinor', header: 'Costo_personal_COP' }, { key: 'laborPct', header: 'Costo_personal_%' }, { key: 'real', header: 'Tipo' }],
  }));

  // ---------------------------------------------------------------- Integrations
  async function integrations(store: Store, r: Range, req: Request) {
    const invoices = (await store.sql<{ data: any }>(
      `SELECT data FROM docs WHERE collection = 'invoices' AND data->>'restaurantId' = $1 AND data->>'status' <> 'accepted' ORDER BY data->>'createdAt' DESC LIMIT 300`,
      [RID]
    )).map((x) => x.data);
    const canPayroll = (ROLE_PERMISSIONS[req.auth!.role] || []).includes('payroll:manage');
    const payrollDocs = canPayroll
      ? (await store.payrollPeriods.find({ restaurantId: RID, status: { in: ['paid', 'transmitted'] } }, { orderBy: 'start', desc: true, limit: 100 }))
          .filter((p) => p.adjusting || (p.status === 'paid' && getPayrollProvider()) || (p.provider && p.provider.status !== 'accepted'))
          .map((p) => ({ id: p.id, start: p.start, end: p.end, status: p.status, provider: p.provider?.name || null, providerStatus: p.provider?.status || 'not_sent', rejectReason: p.provider?.rejectReason || null, adjusting: !!p.adjusting }))
      : null;
    const now = new Date().toISOString();
    const intents = (await store.sql<{ data: any }>(
      `SELECT data FROM docs WHERE collection = 'paymentIntents' AND data->>'restaurantId' = $1
       AND ((data->>'unapplied')::boolean IS TRUE OR (data->>'status' IN ('created', 'pending') AND data->>'expiresAt' < $2)) LIMIT 300`,
      [RID, now]
    )).map((x) => x.data);
    const refunds = (await store.sql<{ data: any }>(
      `SELECT data FROM docs WHERE collection = 'gatewayRefunds' AND data->>'restaurantId' = $1 AND data->>'status' IN ('requested', 'pending', 'error') LIMIT 300`,
      [RID]
    )).map((x) => x.data);
    const overpaid = (await store.sql<{ data: any }>(
      `SELECT data FROM docs WHERE collection = 'orders' AND data->>'restaurantId' = $1 AND COALESCE((data->>'overpaidMinor')::bigint, 0) > 0 LIMIT 300`,
      [RID]
    )).map((x) => x.data);
    const unpaidDone = (await inRange<Order>(store, 'orders', 'createdAt', r.fromIso, r.toIso)).filter(
      (o) => ['served', 'delivered', 'completed'].includes(o.status) && o.paymentStatus !== 'paid'
    );
    const tills = (await inRange<any>(store, 'cashSessions', 'openedAt', r.fromIso, r.toIso)).filter(
      (s) => s.status === 'closed' && s.differenceMinor && Object.values(s.differenceMinor as Record<string, number>).some((v) => v !== 0)
    );
    const unreconciled = [
      ...intents.map((i) => ({ kind: i.unapplied ? 'payment_unapplied' : 'payment_stuck', ref: i.reference, orderId: i.orderId, amountMinor: i.amountMinor, at: i.updatedAt || i.createdAt, status: i.status })),
      ...refunds.map((f) => ({ kind: 'refund_open', ref: f.providerRefundId || f.id, orderId: f.orderId, amountMinor: f.amountMinor, at: f.updatedAt, status: f.status })),
      ...overpaid.map((o) => ({ kind: 'overpaid', ref: o.orderNumber, orderId: o.id, amountMinor: o.overpaidMinor, at: o.updatedAt, status: o.paymentStatus })),
      ...unpaidDone.map((o) => ({ kind: 'served_unpaid', ref: o.orderNumber, orderId: o.id, amountMinor: o.totalMinor, at: o.updatedAt, status: o.paymentStatus })),
      ...tills.map((s) => ({ kind: 'till_difference', ref: s.id, orderId: '', amountMinor: Object.values(s.differenceMinor as Record<string, number>).reduce((a, b) => a + b, 0), at: s.closedAt, status: 'closed' })),
    ].sort((a, b) => (a.at < b.at ? 1 : -1));
    return {
      invoices: invoices.map((i) => ({ id: i.id, orderNumber: i.orderNumber, kind: i.kind, status: i.status, totalMinor: i.totalMinor, attempts: i.attempts, rejectReason: i.rejectReason || null, at: i.lastAttemptAt || i.createdAt })),
      payroll: payrollDocs,
      unreconciled,
    };
  }
  section('invoices:manage', 'integrations', integrations, (d) => ({
    rows: [
      ...d.invoices.map((i: any) => ({ area: 'Facturacion', ref: i.orderNumber, kind: i.kind, status: i.status, amountMinor: i.totalMinor, detail: i.rejectReason || `${i.attempts} intento(s)`, at: i.at })),
      ...(d.payroll || []).map((p: any) => ({ area: 'Nomina electronica', ref: `${p.start} a ${p.end}`, kind: p.adjusting ? 'ajuste' : 'nomina', status: p.providerStatus, amountMinor: '', detail: p.rejectReason || '', at: p.end })),
      ...d.unreconciled.map((u: any) => ({ area: 'Pagos', ref: u.ref, kind: u.kind, status: u.status, amountMinor: u.amountMinor, detail: '', at: u.at })),
    ],
    cols: [{ key: 'area', header: 'Area' }, { key: 'ref', header: 'Referencia' }, { key: 'kind', header: 'Tipo' }, { key: 'status', header: 'Estado' }, { key: 'amountMinor', header: 'Valor_COP' }, { key: 'detail', header: 'Detalle' }, { key: 'at', header: 'Fecha' }],
  }));
}
