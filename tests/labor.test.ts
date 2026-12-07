// Hour classification and the holiday calendar, without a database.
import test from 'node:test';
import assert from 'node:assert/strict';
import { colombianHolidays } from '../src/lib/holidays';
import { classifyHours, defaultLaborParameters, localToUtc, mondayOf, paramsAt, scheduleWarnings, shiftMinutes } from '../src/lib/labor';

const sets = defaultLaborParameters();
const at = (date: string, hhmm: string) => new Date(localToUtc(date, hhmm)).toISOString();
const entry = (id: string, date: string, a: string, endDate: string, b: string) => ({ id, clockIn: at(date, a), clockOut: at(endDate, b) });
const holidays2026 = new Set(colombianHolidays(2026).map((x) => x.date));

test('2026 holidays: the 19 days, Ley Emiliani moves and the new Chiquinquirá holiday (Ley 2578 de 2026)', () => {
  assert.deepEqual(colombianHolidays(2026).map((x) => x.date), [
    '2026-01-01', '2026-01-12', '2026-03-23', '2026-04-02', '2026-04-03', '2026-05-01', '2026-05-18', '2026-06-08', '2026-06-15', '2026-06-29',
    '2026-07-13', '2026-07-20', '2026-08-07', '2026-08-17', '2026-10-12', '2026-11-02', '2026-11-16', '2026-12-08', '2026-12-25',
  ]);
  const y2025 = colombianHolidays(2025).map((x) => x.date);
  assert.equal(y2025.length, 18, 'no Chiquinquirá before 2026');
  for (const d of ['2025-04-17', '2025-04-18', '2025-06-02', '2025-06-23', '2025-06-30']) assert.ok(y2025.includes(d), d);
});

test('parameters: the set in force by date', () => {
  assert.equal(paramsAt(sets, '2025-12-24')!.nightStart, '21:00');
  assert.equal(paramsAt(sets, '2025-12-25')!.nightStart, '19:00');
  assert.equal(paramsAt(sets, '2026-07-14')!.maxWeeklyHours, 44);
  assert.equal(paramsAt(sets, '2026-07-15')!.maxWeeklyHours, 42);
  assert.equal(paramsAt(sets, '2026-07-01')!.sundayHolidaySurchargePct, 90);
  assert.equal(paramsAt(sets, '2025-01-01'), null);
});

test('day and night, with the night window of each date', () => {
  let c = classifyHours([entry('a', '2026-08-01', '15:00', '2026-08-01', '23:00')], sets, holidays2026);
  assert.equal(c.totals.ordinaryDay, 240);
  assert.equal(c.totals.ordinaryNight, 240, 'from 19:00');
  c = classifyHours([entry('b', '2025-12-20', '18:00', '2025-12-20', '22:00')], sets, new Set());
  assert.equal(c.totals.ordinaryDay, 180, 'before 25/12/2025 the night started at 21:00');
  assert.equal(c.totals.ordinaryNight, 60);
});

test('Sunday and holiday work, including the part after midnight', () => {
  // Saturday 22:00 to Sunday 02:00.
  let c = classifyHours([entry('a', '2026-08-01', '22:00', '2026-08-02', '02:00')], sets, holidays2026);
  assert.equal(c.totals.ordinaryNight, 120);
  assert.equal(c.totals.holidayNight, 120);
  // Monday 20 July is a holiday.
  c = classifyHours([entry('b', '2026-07-20', '10:00', '2026-07-20', '12:00')], sets, holidays2026);
  assert.equal(c.totals.holidayDay, 120);
});

test('overtime by day and by week', () => {
  // Monday 08:00–19:30: 9 h ordinary, then 2 h extra by day and 30 min extra by night.
  let c = classifyHours([entry('a', '2026-08-03', '08:00', '2026-08-03', '19:30')], sets, holidays2026);
  assert.deepEqual([c.totals.ordinaryDay, c.totals.overtimeDay, c.totals.overtimeNight], [540, 120, 30]);
  // Six days of 8 h (Mon–Sat) = 48 h: past 42 h the rest is overtime.
  // Week of 24 August 2026: no holidays (7 August, Boyacá, would count as holiday work).
  const week = [24, 25, 26, 27, 28, 29].map((d) => entry(`d${d}`, `2026-08-${d}`, '08:00', `2026-08-${d}`, '16:00'));
  c = classifyHours(week, sets, holidays2026);
  assert.equal(c.totals.ordinaryDay, 42 * 60);
  assert.equal(c.totals.overtimeDay, 6 * 60);
  assert.equal(c.byEntry.d29.overtimeDay, 6 * 60, 'the last hours of the week are the extra ones');
  // An open entry is left out and reported.
  c = classifyHours([{ id: 'open', clockIn: at('2026-08-03', '08:00'), clockOut: null }], sets, holidays2026);
  assert.deepEqual(c.open, ['open']);
  assert.equal(c.workedMinutes, 0);
});

test('schedule warnings: long day, long week, overlap; shifts across midnight', () => {
  assert.equal(shiftMinutes('22:00', '02:00'), 240);
  assert.equal(mondayOf('2026-12-06'), '2026-11-30');
  const s = (id: string, date: string, start: string, end: string) => ({ id, employeeId: 'e1', date, start, end, status: 'scheduled' as const });
  const w = scheduleWarnings([
    s('a', '2026-12-07', '08:00', '20:00'),
    s('b', '2026-12-07', '19:00', '23:00'),
    ...['08', '09', '10', '11'].map((d) => s(`c${d}`, `2026-12-${d}`, '09:00', '18:00')),
  ], sets);
  assert.ok(w.some((x) => x.kind === 'daily_over' && x.shiftId === 'a'));
  assert.ok(w.some((x) => x.kind === 'overlap' && x.shiftId === 'b'));
  assert.ok(w.some((x) => x.kind === 'weekly_over' && x.date === '2026-12-07' && x.minutes === 52 * 60));
});
