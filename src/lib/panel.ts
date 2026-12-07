// KAONASHI — single panel (phase 7): the pure pieces behind it, so they can be tested without a database.
// Times are local to Bogotá (UTC-5, no daylight saving).
import type { Order, OrderChannel } from './types';

/** A block of the day the restaurant works in ("turno"). end at or before start = crosses midnight. */
export interface DayPart {
  id: string;
  label: string;
  start: string; // HH:MM
  end: string; // HH:MM
}

/**
 * Operational default, not a legal value: Maps shows lunch hours on weekends from 13:00 and evening service from 17:00.
 * The admin can change it in the panel.
 */
export const DEFAULT_DAYPARTS: DayPart[] = [
  { id: 'tarde', label: 'Tarde', start: '12:00', end: '17:00' },
  { id: 'noche', label: 'Noche', start: '17:00', end: '00:00' },
];
/** Anything outside the configured blocks. */
export const OFF_PART = 'fuera';

const OFFSET_MS = 5 * 3600_000;
const toMin = (hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
};

/** Local date and minute of the day of an instant. */
export function localOf(iso: string): { date: string; minute: number } {
  const t = new Date(Date.parse(iso) - OFFSET_MS);
  return { date: t.toISOString().slice(0, 10), minute: t.getUTCHours() * 60 + t.getUTCMinutes() };
}

/** Windows of each part on a local day, in minutes since that day's midnight (may pass 1440). */
function windows(parts: DayPart[]) {
  return parts.map((p) => {
    const s = toMin(p.start);
    let e = toMin(p.end);
    if (e <= s) e += 1440;
    return { id: p.id, s, e };
  });
}

/**
 * The part an instant falls in, and the local date the part started on: an order at 00:30 inside a 17:00–01:00 block
 * belongs to the previous day's evening.
 */
export function dayPartOf(iso: string, parts: DayPart[]): { date: string; part: string } {
  const { date, minute } = localOf(iso);
  for (const w of windows(parts)) {
    if (minute >= w.s && minute < w.e) return { date, part: w.id };
    if (w.e > 1440 && minute + 1440 >= w.s && minute + 1440 < w.e) return { date: addDays(date, -1), part: w.id };
  }
  return { date, part: OFF_PART };
}

export function addDays(date: string, n: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** Midnight of a local date, as epoch ms. */
const localMidnight = (date: string) => Date.parse(`${date}T00:00:00Z`) + OFFSET_MS;

/**
 * Splits worked time into "date|part" keys, in minutes. Time outside every block goes to "date|fuera".
 * Used to spread the cost of each person over the blocks they actually worked.
 */
export function splitByDayPart(clockIn: string, clockOut: string, parts: DayPart[]): Map<string, number> {
  const out = new Map<string, number>();
  const a = Date.parse(clockIn);
  const b = Date.parse(clockOut);
  if (!(b > a)) return out;
  const add = (k: string, ms: number) => ms > 0 && out.set(k, (out.get(k) || 0) + ms / 60000);
  const ws = windows(parts);
  let covered = 0;
  // A block that started the day before can reach into the first day.
  for (let date = addDays(localOf(clockIn).date, -1); localMidnight(date) < b; date = addDays(date, 1)) {
    const m0 = localMidnight(date);
    for (const w of ws) {
      const ms = Math.min(b, m0 + w.e * 60000) - Math.max(a, m0 + w.s * 60000);
      if (ms > 0) {
        add(`${date}|${w.id}`, ms);
        covered += ms;
      }
    }
  }
  const off = b - a - covered;
  if (off > 0) add(`${localOf(clockIn).date}|${OFF_PART}`, off);
  return out;
}

export const channelOf = (o: Pick<Order, 'channel' | 'source'>): OrderChannel => o.channel || (o.source === 'online' ? 'web' : 'local');

const READY_STATUSES = ['quality_check', 'ready_for_pickup', 'out_for_delivery', 'served', 'delivered', 'completed'];

/**
 * Minutes from the moment the kitchen gets the order (status "received") until it is ready: the last station ticket
 * marked ready, or else the first status that means ready. null when either end is unknown.
 */
export function kitchenMinutes(o: Pick<Order, 'createdAt' | 'statusHistory' | 'stationTickets'>): number | null {
  const hist = o.statusHistory || [];
  const received = hist.find((x) => x.status === 'received')?.timestamp || hist.find((x) => x.status === 'preparing')?.timestamp;
  if (!received) return null;
  const tickets = (o.stationTickets || []).filter((t) => t.readyAt);
  const ready = tickets.length && tickets.length === (o.stationTickets || []).length
    ? tickets.map((t) => t.readyAt!).sort().at(-1)
    : hist.find((x) => READY_STATUSES.includes(x.status) && x.timestamp >= received)?.timestamp;
  if (!ready) return null;
  const m = (Date.parse(ready) - Date.parse(received)) / 60000;
  return m >= 0 && m < 24 * 60 ? m : null;
}

export const DELIVERY_STAGES = ['toKitchen', 'kitchenToLeft', 'leftToArrived', 'arrivedToDone'] as const;
export type DeliveryStage = (typeof DELIVERY_STAGES)[number];

/** Minutes of each stage of an entrega, from the three notices and the outcome. Unknown stages are left out. */
export function deliveryStages(o: Pick<Order, 'createdAt' | 'delivery'>): Partial<Record<DeliveryStage, number>> {
  const d = o.delivery;
  if (!d) return {};
  const at = (stage: 'kitchen' | 'left' | 'arrived') => d.notices.find((n) => n.stage === stage)?.at;
  const span = (x?: string, y?: string) => {
    if (!x || !y) return undefined;
    const m = (Date.parse(y) - Date.parse(x)) / 60000;
    return m >= 0 && m < 24 * 60 ? m : undefined;
  };
  const arrived = d.arrivedAt || at('arrived');
  const out: Partial<Record<DeliveryStage, number>> = {
    toKitchen: span(o.createdAt, at('kitchen')),
    kitchenToLeft: span(at('kitchen'), at('left')),
    leftToArrived: span(at('left'), arrived),
    arrivedToDone: span(arrived, d.outcome?.at),
  };
  for (const k of DELIVERY_STAGES) if (out[k] === undefined) delete out[k];
  return out;
}

/** Average, median and 90th percentile, rounded to one decimal. */
export function stats(values: number[]): { n: number; avg: number | null; median: number | null; p90: number | null } {
  if (!values.length) return { n: 0, avg: null, median: null, p90: null };
  const s = [...values].sort((a, b) => a - b);
  const q = (p: number) => {
    const i = (s.length - 1) * p;
    const lo = Math.floor(i);
    return s[lo] + (s[Math.ceil(i)] - s[lo]) * (i - lo);
  };
  const r = (x: number) => Math.round(x * 10) / 10;
  return { n: s.length, avg: r(s.reduce((a, b) => a + b, 0) / s.length), median: r(q(0.5)), p90: r(q(0.9)) };
}

/**
 * Spreads each person's cost for a pay period over the blocks they clocked, in proportion to their minutes.
 * A person with cost but no clocked minutes (paid while on leave, or who does not clock) goes to "unassigned".
 */
export function allocateLabor(
  costs: { employeeId: string; costMinor: number }[],
  minutes: Map<string, Map<string, number>>
): { byKey: Map<string, number>; unassignedMinor: number } {
  const byKey = new Map<string, number>();
  let unassignedMinor = 0;
  for (const c of costs) {
    const m = minutes.get(c.employeeId);
    const total = m ? [...m.values()].reduce((a, b) => a + b, 0) : 0;
    if (!total) {
      unassignedMinor += c.costMinor;
      continue;
    }
    for (const [k, v] of m!) byKey.set(k, (byKey.get(k) || 0) + (c.costMinor * v) / total);
  }
  return { byKey, unassignedMinor };
}

/** Share of a in b, as a percentage with one decimal; null without a base. */
export const share = (a: number, b: number) => (b > 0 ? Math.round((a / b) * 1000) / 10 : null);
