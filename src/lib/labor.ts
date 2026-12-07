// KAONASHI — hours worked, classified the way Colombian payroll needs them. Pure functions.
// No legal value is written here: limits, night window and surcharges come from LaborParameters (dated),
// and holidays from the holidays table. Colombia keeps UTC−5 all year (no daylight saving time).
import type { LaborParameters, LaborValues, Shift } from './types';

const OFFSET_MS = -5 * 3600_000;
const DAY_MS = 86_400_000;

export interface LocalParts {
  date: string;
  /** Minutes since local midnight. */
  minute: number;
  /** 0 = Sunday. */
  dow: number;
}

export function localParts(ms: number): LocalParts {
  const d = new Date(ms + OFFSET_MS);
  return { date: d.toISOString().slice(0, 10), minute: d.getUTCHours() * 60 + d.getUTCMinutes(), dow: d.getUTCDay() };
}

/** UTC instant of a local date and HH:MM. */
export function localToUtc(date: string, hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return Date.parse(`${date}T00:00:00Z`) + (h * 60 + m) * 60_000 - OFFSET_MS;
}

export const hhmmToMin = (s: string) => {
  const [h, m] = s.split(':').map(Number);
  return h * 60 + m;
};

export function addDaysIso(date: string, n: number): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) + n * DAY_MS).toISOString().slice(0, 10);
}

/** Monday of the week (Monday to Sunday) a local date belongs to. */
export function mondayOf(date: string): string {
  const dow = new Date(`${date}T00:00:00Z`).getUTCDay();
  return addDaysIso(date, -((dow + 6) % 7));
}

/** The parameter set in force on a local date (the latest one that started on or before it). */
export function paramsAt(sets: Pick<LaborParameters, 'validFrom' | 'values'>[], date: string): LaborValues | null {
  let best: Pick<LaborParameters, 'validFrom' | 'values'> | null = null;
  for (const s of sets) if (s.validFrom <= date && (!best || s.validFrom > best.validFrom)) best = s;
  return best?.values || null;
}

/** Inside the night window, which usually wraps midnight (for example 19:00–06:00). */
export function isNight(minute: number, v: Pick<LaborValues, 'nightStart' | 'nightEnd'>): boolean {
  const s = hhmmToMin(v.nightStart);
  const e = hhmmToMin(v.nightEnd);
  return s > e ? minute >= s || minute < e : minute >= s && minute < e;
}

/** Length of a scheduled shift; an end at or before the start crosses midnight. */
export function shiftMinutes(start: string, end: string): number {
  const s = hhmmToMin(start);
  const e = hhmmToMin(end);
  return e > s ? e - s : e + 1440 - s;
}

export const HOUR_BUCKETS = ['ordinaryDay', 'ordinaryNight', 'holidayDay', 'holidayNight', 'overtimeDay', 'overtimeNight', 'overtimeHolidayDay', 'overtimeHolidayNight'] as const;
export type HourBucket = (typeof HOUR_BUCKETS)[number];
export type Buckets = Record<HourBucket, number>;
export const emptyBuckets = (): Buckets => Object.fromEntries(HOUR_BUCKETS.map((b) => [b, 0])) as Buckets;

export interface WorkInterval {
  id: string;
  clockIn: string;
  clockOut: string | null;
}

export interface Classification {
  /** Minutes per bucket for each entry. */
  byEntry: Record<string, Buckets>;
  totals: Buckets;
  workedMinutes: number;
  /** Entries without a clock-out are left out until someone closes or corrects them. */
  open: string[];
  /** Days with no parameter set in force (nothing can be classified there). */
  missingParams: string[];
}

/**
 * Classifies every worked minute of one employee:
 * - night when it falls in the night window in force that day;
 * - Sunday/holiday by the calendar day the minute falls on (work after midnight into a Sunday is Sunday work);
 * - overtime once the day's work (counted on the day the entry started) passes the daily limit,
 *   or the week's (Monday to Sunday) passes the weekly limit. Earlier minutes are ordinary.
 */
export function classifyHours(entries: WorkInterval[], sets: Pick<LaborParameters, 'validFrom' | 'values'>[], holidays: Set<string>): Classification {
  const out: Classification = { byEntry: {}, totals: emptyBuckets(), workedMinutes: 0, open: [], missingParams: [] };
  const perDay = new Map<string, number>();
  const perWeek = new Map<string, number>();
  const missing = new Set<string>();
  const sorted = [...entries].sort((a, b) => a.clockIn.localeCompare(b.clockIn));
  for (const e of sorted) {
    if (!e.clockOut) {
      out.open.push(e.id);
      continue;
    }
    const b = emptyBuckets();
    out.byEntry[e.id] = b;
    const startMs = Date.parse(e.clockIn);
    const minutes = Math.max(0, Math.floor((Date.parse(e.clockOut) - startMs) / 60_000));
    const workday = localParts(startMs).date;
    const week = mondayOf(workday);
    const dayParams = paramsAt(sets, workday);
    if (!dayParams) {
      missing.add(workday);
      continue;
    }
    for (let i = 0; i < minutes; i++) {
      const p = localParts(startMs + i * 60_000);
      const v = paramsAt(sets, p.date) || dayParams;
      const night = isNight(p.minute, v);
      const holiday = p.dow === 0 || holidays.has(p.date);
      const d = (perDay.get(workday) || 0) + 1;
      const w = (perWeek.get(week) || 0) + 1;
      perDay.set(workday, d);
      perWeek.set(week, w);
      const overtime = d > dayParams.maxDailyHours * 60 || w > dayParams.maxWeeklyHours * 60;
      const bucket: HourBucket = overtime
        ? holiday ? (night ? 'overtimeHolidayNight' : 'overtimeHolidayDay') : night ? 'overtimeNight' : 'overtimeDay'
        : holiday ? (night ? 'holidayNight' : 'holidayDay') : night ? 'ordinaryNight' : 'ordinaryDay';
      b[bucket]++;
      out.totals[bucket]++;
      out.workedMinutes++;
    }
  }
  out.missingParams = [...missing].sort();
  return out;
}

export interface ScheduleWarning {
  employeeId: string;
  kind: 'weekly_over' | 'daily_over' | 'overlap';
  /** Monday of the week, or the shift's date. */
  date: string;
  minutes: number;
  limitMinutes?: number;
  shiftId?: string;
}

/** Warnings for a schedule: a week or a shift beyond the limits in force, or two shifts of one person overlapping. */
export function scheduleWarnings(shifts: Pick<Shift, 'id' | 'employeeId' | 'date' | 'start' | 'end' | 'status'>[], sets: Pick<LaborParameters, 'validFrom' | 'values'>[]): ScheduleWarning[] {
  const out: ScheduleWarning[] = [];
  const live = shifts.filter((s) => s.status !== 'cancelled');
  const weeks = new Map<string, number>();
  for (const s of live) {
    const mins = shiftMinutes(s.start, s.end);
    const v = paramsAt(sets, s.date);
    if (v && mins > v.maxDailyHours * 60) out.push({ employeeId: s.employeeId, kind: 'daily_over', date: s.date, minutes: mins, limitMinutes: v.maxDailyHours * 60, shiftId: s.id });
    const k = `${s.employeeId}|${mondayOf(s.date)}`;
    weeks.set(k, (weeks.get(k) || 0) + mins);
  }
  for (const [k, mins] of weeks) {
    const [employeeId, monday] = k.split('|');
    const v = paramsAt(sets, addDaysIso(monday, 6));
    if (v && mins > v.maxWeeklyHours * 60) out.push({ employeeId, kind: 'weekly_over', date: monday, minutes: mins, limitMinutes: v.maxWeeklyHours * 60 });
  }
  const byEmp = new Map<string, typeof live>();
  for (const s of live) byEmp.set(s.employeeId, [...(byEmp.get(s.employeeId) || []), s]);
  for (const [employeeId, list] of byEmp) {
    const iv = list.map((s) => ({ s, a: localToUtc(s.date, s.start), b: localToUtc(s.date, s.start) + shiftMinutes(s.start, s.end) * 60_000 })).sort((x, y) => x.a - y.a);
    for (let i = 1; i < iv.length; i++) if (iv[i].a < iv[i - 1].b) out.push({ employeeId, kind: 'overlap', date: iv[i].s.date, minutes: Math.round((iv[i - 1].b - iv[i].a) / 60_000), shiftId: iv[i].s.id });
  }
  return out;
}

/** Interval of a scheduled shift in UTC milliseconds. */
export function shiftInterval(s: Pick<Shift, 'date' | 'start' | 'end'>): [number, number] {
  const a = localToUtc(s.date, s.start);
  return [a, a + shiftMinutes(s.start, s.end) * 60_000];
}

/**
 * Starting parameter sets, with their legal source. They are data, not code: the admin adds a new dated set
 * when the law or the accountant says so. Values to be confirmed by the accountant before paying.
 */
export function defaultLaborParameters(): { validFrom: string; values: LaborValues; source: string }[] {
  const base = { maxDailyHours: 9, nightEnd: '06:00', nightSurchargePct: 35, overtimeDayPct: 25, overtimeNightPct: 75 };
  const note = ' Nocturno 35 %, extra diurna 25 %, extra nocturna 75 % (CST arts. 168 y 179). Máximo diario 9 h: CST art. 161 lit. c (jornada flexible). Confirmar con el contador.';
  return [
    { validFrom: '2025-07-15', values: { ...base, maxWeeklyHours: 44, nightStart: '21:00', sundayHolidaySurchargePct: 80 }, source: 'Ley 2101 de 2021 (44 h desde el 15/07/2025); Ley 2466 de 2025 (dominical 80 % desde el 01/07/2025); CST art. 168.' + note },
    { validFrom: '2025-12-25', values: { ...base, maxWeeklyHours: 44, nightStart: '19:00', sundayHolidaySurchargePct: 80 }, source: 'Ley 2466 de 2025: trabajo nocturno desde las 19:00 a partir del 25/12/2025.' + note },
    { validFrom: '2026-07-01', values: { ...base, maxWeeklyHours: 44, nightStart: '19:00', sundayHolidaySurchargePct: 90 }, source: 'Ley 2466 de 2025: recargo dominical y festivo del 90 % desde el 01/07/2026.' + note },
    { validFrom: '2026-07-15', values: { ...base, maxWeeklyHours: 42, nightStart: '19:00', sundayHolidaySurchargePct: 90 }, source: 'Ley 2101 de 2021: jornada máxima de 42 h semanales desde el 15/07/2026.' + note },
    { validFrom: '2027-07-01', values: { ...base, maxWeeklyHours: 42, nightStart: '19:00', sundayHolidaySurchargePct: 100 }, source: 'Ley 2466 de 2025: recargo dominical y festivo del 100 % desde el 01/07/2027.' + note },
  ];
}
