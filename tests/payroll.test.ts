// Pre-payroll rules with expected values worked out by hand. The minimum wage and transport allowance below are
// TEST FIXTURES (the 2026 figures reported in the press), not values the app ships with: the app leaves them empty
// until the accountant types the ones in force.
import test from 'node:test';
import assert from 'node:assert/strict';
import { computePayroll, computeTermination, days360, defaultPayrollParameters, periodBounds, payrollParamsAt, type PayInput, type PayrollValues } from '../src/lib/payroll';
import { defaultLaborParameters, emptyBuckets, paramsAt } from '../src/lib/labor';

const MIN = 1_750_905; // $1.750.905 (COP minor units are pesos)
const TRANSPORT = 249_095; // $249.095
const fixture = (date: string): PayrollValues => ({ ...payrollParamsAt(defaultPayrollParameters(), date)!, minWageMonthlyMinor: MIN, transportAllowanceMonthlyMinor: TRANSPORT, employerExonerated: false });
const near = (actual: number, expected: number, msg?: string) => assert.ok(Math.abs(actual - expected) <= 1, `${msg || ''} expected ≈${expected}, got ${actual}`);
const line = (r: ReturnType<typeof computePayroll>, code: string) => r.lines.find((l) => l.code === code)?.amountMinor ?? 0;
const base = (over: Partial<PayInput> = {}): PayInput => ({
  employee: { id: 'e1', name: 'Ana', contractType: 'indefinite', startDate: '2025-01-01', endDate: null },
  pay: { payKind: 'monthly', salaryMinor: MIN, arlRiskLevel: 1 },
  period: { start: '2026-01-01', end: '2026-01-15' },
  hours: [], daysWithWork: 0, novelties: [], absences: [],
  ...over,
});

test('commercial calendar and periods', () => {
  assert.equal(days360('2026-01-01', '2026-01-15'), 15);
  assert.equal(days360('2026-01-16', '2026-01-31'), 15);
  assert.equal(days360('2026-02-16', '2026-02-28'), 15);
  assert.equal(days360('2024-02-16', '2024-02-29'), 15);
  assert.equal(days360('2025-03-01', '2026-03-31'), 390);
  assert.deepEqual(periodBounds('biweekly', '2026-02-20'), { start: '2026-02-16', end: '2026-02-28' });
  assert.deepEqual(periodBounds('monthly', '2026-02-20'), { start: '2026-02-01', end: '2026-02-28' });
});

test('defaults leave the minimum wage and transport allowance empty: nothing is computed until they are confirmed', () => {
  const v = payrollParamsAt(defaultPayrollParameters(), '2026-01-01');
  assert.equal(v!.minWageMonthlyMinor, null);
  assert.equal(v!.transportAllowanceMonthlyMinor, null);
  const r = computePayroll(base(), v);
  assert.ok(r.missing.includes('minWageMonthlyMinor'));
  assert.equal(r.lines.length, 0);
  assert.equal(payrollParamsAt(defaultPayrollParameters(), '2026-07-15')!.monthlyHours, 210);
});

test('minimum wage with transport allowance, first half of the month', () => {
  const r = computePayroll(base(), fixture('2026-01-01'));
  assert.deepEqual(r.missing, []);
  near(line(r, 'SALARY'), 875_453, 'salary 15 days');
  near(line(r, 'TRANSPORT'), 124_548, 'transport 15 days');
  near(r.ibcMinor, 875_453);
  near(line(r, 'HEALTH'), 35_018);
  near(line(r, 'PENSION'), 35_018);
  near(r.totals.netMinor, 929_965, 'net $929.965');
  near(line(r, 'PENSION_ER'), 105_054);
  near(line(r, 'PRIMA'), Math.round((875_453 + 124_548) * 0.0833));
  assert.equal(line(r, 'SOLIDARITY'), 0);
  for (const l of r.lines) assert.ok(l.formula.length > 5, `${l.code} explains itself`);
});

test('night shift, Sunday/holiday and overtime surcharges, with the labor values of the day', () => {
  const labor = paramsAt(defaultLaborParameters(), '2026-08-03')!;
  const buckets = { ...emptyBuckets(), ordinaryNight: 180, holidayDay: 120, overtimeDay: 60, overtimeHolidayNight: 60 };
  const r = computePayroll(base({ pay: { payKind: 'monthly', salaryMinor: 2_100_000, arlRiskLevel: 1 }, period: { start: '2026-08-01', end: '2026-08-15' }, hours: [{ values: labor, buckets }] }), fixture('2026-08-01'));
  // $2.100.000 ÷ 210 h = $10.000 per hour.
  near(line(r, 'NIGHT'), 10_500, '3 h × 35 %');
  near(line(r, 'HOLIDAY_DAY'), 18_000, '2 h × 90 %');
  near(line(r, 'OT_DAY'), 12_500, '1 h × 125 %');
  near(line(r, 'OT_HOLIDAY_NIGHT'), 26_500, '1 h × (100 + 90 + 75) %');
  near(line(r, 'SALARY'), 1_050_000);
  near(r.ibcMinor, 1_050_000 + 10_500 + 18_000 + 12_500 + 26_500, 'surcharges count for social security');
  near(line(r, 'TRANSPORT'), 124_548, 'still under two minimum wages');
});

test('sickness: days 1–2 by the employer, the rest by the EPS, never under the minimum wage', () => {
  const r = computePayroll(base({ novelties: [{ id: 'n', employeeId: 'e1', kind: 'sick_leave', days: 4, support: 'Incapacidad EPS 123' }] }), fixture('2026-01-01'));
  near(line(r, 'SALARY'), 641_999, '11 days');
  near(line(r, 'SICK'), 233_454, '4 days at the minimum daily wage (2/3 would be lower)');
  near(line(r, 'TRANSPORT'), 91_335, 'only the 11 days worked');
  assert.match(r.lines.find((l) => l.code === 'SICK')!.formula, /EPS/);
});

test('hired in the middle of the period, left in the middle of the period', () => {
  let r = computePayroll(base({ employee: { id: 'e1', name: 'Ana', contractType: 'indefinite', startDate: '2026-01-10' } }), fixture('2026-01-01'));
  assert.equal(r.activeDays, 6);
  near(line(r, 'SALARY'), 350_181);
  r = computePayroll(base({ employee: { id: 'e1', name: 'Ana', contractType: 'indefinite', startDate: '2025-01-01', endDate: '2026-01-05' } }), fixture('2026-01-01'));
  assert.equal(r.activeDays, 5);
  assert.ok(r.notes.some((n) => /retiró/.test(n)));
});

test('hourly work, unexcused absence, service contracts and informal work', () => {
  const labor = paramsAt(defaultLaborParameters(), '2026-01-05')!;
  let r = computePayroll(base({ pay: { payKind: 'hourly', hourlyMinor: 10_000, arlRiskLevel: 1 }, hours: [{ values: labor, buckets: { ...emptyBuckets(), ordinaryDay: 600 } }], daysWithWork: 2 }), fixture('2026-01-01'));
  near(line(r, 'HOURS_DAY'), 100_000, '10 h × $10.000');
  near(line(r, 'TRANSPORT'), 16_606, '2 days with work');
  near(r.ibcMinor, 100_000, 'hourly staff contribute on what they earned');
  assert.ok(r.notes.some((n) => /Decreto 2616/.test(n)), 'the part-time minimum is flagged for the accountant');
  assert.ok(r.totals.netMinor > 0);
  r = computePayroll(base({ pay: { payKind: 'hourly', hourlyMinor: 10_000, arlRiskLevel: 1 } }), fixture('2026-01-01'));
  assert.ok(r.excluded, 'no hours, no payroll');
  r = computePayroll(base({ absences: [{ shiftId: 's1', date: '2026-01-05', minutes: 240 }] }), fixture('2026-01-01'));
  near(line(r, 'ABSENCE'), -Math.round((MIN / 220) * 4), '4 h deducted at the hour value');
  r = computePayroll(base({ employee: { id: 'e1', name: 'Ana', contractType: 'service_contract', startDate: '2025-01-01' } }), fixture('2026-01-01'));
  assert.ok(r.excluded);
  r = computePayroll(base({ employee: { id: 'e1', name: 'Ana', contractType: 'informal', startDate: '2025-01-01' } }), fixture('2026-01-01'));
  assert.ok(r.notes.some((n) => /contrato realidad/.test(n)));
});

test('termination draft: pending pay, proportional benefits, vacations and the indemnity', () => {
  const t = computeTermination({
    employee: { id: 'e1', name: 'Ana', contractType: 'informal', startDate: '2025-03-01' }, pay: { payKind: 'monthly', salaryMinor: MIN },
    endDate: '2026-03-31', reason: 'without_just_cause', paidThrough: '2026-03-15', vacationDaysTaken: 0,
  }, fixture('2026-03-01'));
  const l = (c: string) => t.lines.find((x) => x.code === c)?.amountMinor ?? 0;
  near(l('PENDING_SALARY'), 875_453, '15 days');
  near(l('PENDING_TRANSPORT'), 124_548);
  near(l('PRIMA'), 500_000, '$2.000.000 × 90 ÷ 360');
  near(l('CESANTIAS'), 500_000);
  near(l('CESANTIAS_INT'), 15_000);
  near(l('VACATION'), 948_407, '16,25 days');
  near(l('INDEMNITY'), 1_848_178, '30 days + 20 × 30/360');
  assert.ok(t.notes[0].includes('Borrador'));
  const resign = computeTermination({ employee: { id: 'e1', name: 'Ana', contractType: 'indefinite', startDate: '2025-03-01' }, pay: { payKind: 'monthly', salaryMinor: MIN }, endDate: '2026-03-31', reason: 'resignation', paidThrough: '2026-03-15', vacationDaysTaken: 5 }, fixture('2026-03-01'));
  assert.equal(resign.lines.some((x) => x.code === 'INDEMNITY'), false);
});
