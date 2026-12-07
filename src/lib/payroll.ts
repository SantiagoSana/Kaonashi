// KAONASHI — pre-payroll calculation (prenómina). Pure functions: no database, no clock.
// No legal value lives here: every amount and percentage comes from PayrollValues / LaborValues, which are dated
// rows the accountant validates. The result is a proposal someone approves before paying; the legal document
// (nómina electrónica) is sent by an authorized provider, never built here.
import type { LaborValues } from './types';
import { HOUR_BUCKETS, type Buckets, type HourBucket } from './labor';

/** Dated payroll values. Money in COP minor units, which are whole pesos (COP has no decimals here). Percentages as 0–100. null = not confirmed yet. */
export interface PayrollValues {
  minWageMonthlyMinor: number | null;
  transportAllowanceMonthlyMinor: number | null;
  /** Transport allowance goes to whoever earns up to this many minimum wages. */
  transportCapMinWages: number | null;
  /** Divisor from monthly salary to hourly value (e.g. 44 h/week → 220, 42 h → 210). */
  monthlyHours: number | null;
  healthEmployeePct: number | null;
  pensionEmployeePct: number | null;
  /** Fondo de solidaridad pensional, from this many minimum wages. */
  solidarityPct: number | null;
  solidarityFromMinWages: number | null;
  healthEmployerPct: number | null;
  pensionEmployerPct: number | null;
  ccfPct: number | null;
  senaPct: number | null;
  icbfPct: number | null;
  /** Art. 114-1 E.T.: employer health, SENA and ICBF waived for workers under the cap. The accountant decides if it applies. */
  employerExonerated: boolean | null;
  exonerationCapMinWages: number | null;
  /** ARL rate by risk level I–V. */
  arlPctByLevel: (number | null)[];
  primaPct: number | null;
  cesantiasPct: number | null;
  cesantiasInterestAnnualPct: number | null;
  vacationPct: number | null;
  /** Common sickness: share of the daily salary paid, and days the employer pays before the EPS. */
  sickPayPct: number | null;
  sickEmployerDays: number | null;
  /** Vacation days per year of work (for the termination draft). */
  vacationDaysPerYear: number | null;
  /** Indefinite contract ended without just cause, salary under the cap: days for the first year and each year after. */
  indemnityFirstYearDays: number | null;
  indemnityNextYearsDays: number | null;
  indemnityHighFirstYearDays: number | null;
  indemnityHighNextYearsDays: number | null;
  indemnityHighFromMinWages: number | null;
}

export const PAYROLL_VALUE_KEYS = [
  'minWageMonthlyMinor', 'transportAllowanceMonthlyMinor', 'transportCapMinWages', 'monthlyHours', 'healthEmployeePct', 'pensionEmployeePct',
  'solidarityPct', 'solidarityFromMinWages', 'healthEmployerPct', 'pensionEmployerPct', 'ccfPct', 'senaPct', 'icbfPct', 'employerExonerated',
  'exonerationCapMinWages', 'arlPctByLevel', 'primaPct', 'cesantiasPct', 'cesantiasInterestAnnualPct', 'vacationPct', 'sickPayPct',
  'sickEmployerDays', 'vacationDaysPerYear', 'indemnityFirstYearDays', 'indemnityNextYearsDays', 'indemnityHighFirstYearDays',
  'indemnityHighNextYearsDays', 'indemnityHighFromMinWages',
] as const satisfies readonly (keyof PayrollValues)[];

export interface PayrollParameters {
  validFrom: string;
  values: PayrollValues;
  source: string;
}

export const NOVELTY_KINDS = ['sick_leave', 'work_accident', 'paid_leave', 'unpaid_leave', 'vacation', 'bonus', 'loan', 'deduction'] as const;
export type NoveltyKind = (typeof NOVELTY_KINDS)[number];
export interface Novelty {
  id: string;
  employeeId: string;
  kind: NoveltyKind;
  /** Day-based kinds. */
  days?: number;
  startDate?: string | null;
  /** Money kinds (bonus, loan, deduction). */
  amountMinor?: number;
  /** Bonus: true = salary (counts for social security and benefits); false = not salary. */
  salary?: boolean;
  /** Reference of the supporting document (incapacity number, signed authorization...). */
  support: string;
  description?: string;
}

export type LineGroup = 'earning' | 'deduction' | 'employer' | 'provision';
export interface PayLine {
  code: string;
  group: LineGroup;
  label: string;
  qty?: number;
  unit?: 'días' | 'h';
  baseMinor?: number;
  ratePct?: number;
  amountMinor: number;
  /** How the amount was obtained, in words a person can check by hand. */
  formula: string;
}

export interface PayInput {
  employee: { id: string; name: string; contractType: string; startDate: string; endDate?: string | null };
  /** From the encrypted staff file. */
  pay: { payKind?: 'monthly' | 'hourly'; salaryMinor?: number; hourlyMinor?: number; arlRiskLevel?: number } | null;
  period: { start: string; end: string };
  /** Minutes worked by kind, grouped by the labor values in force on the day they were worked. */
  hours: { values: LaborValues; buckets: Buckets }[];
  /** Distinct days with clocked work (transport allowance of hourly staff). */
  daysWithWork: number;
  novelties: Novelty[];
  /** Scheduled shifts with no clocking that were not excused. */
  absences: { shiftId: string; date: string; minutes: number }[];
}

export interface PayResult {
  employeeId: string;
  name: string;
  payKind: 'monthly' | 'hourly' | null;
  activeDays: number;
  lines: PayLine[];
  ibcMinor: number;
  totals: { earningsMinor: number; deductionsMinor: number; netMinor: number; employerMinor: number; provisionsMinor: number; employerCostMinor: number };
  notes: string[];
  /** Values that must be confirmed before this person's payroll can be computed. */
  missing: string[];
  excluded?: string;
}

// ---------------------------------------------------------------- Helpers
/** Whole pesos (COP minor units are pesos). */
export const roundPeso = (minor: number) => Math.round(minor);
export const cop = (minor: number) => `${minor < 0 ? '-' : ''}$${Math.abs(Math.round(minor)).toLocaleString('es-CO')}`;
const pct = (n: number) => `${n.toLocaleString('es-CO', { maximumFractionDigits: 3 })} %`;
const num = (n: number) => n.toLocaleString('es-CO', { maximumFractionDigits: 2 });

const isLastDayOfFeb = (iso: string) => {
  const [y, m, d] = iso.split('-').map(Number);
  return m === 2 && d === new Date(Date.UTC(y, 2, 0)).getUTCDate();
};
/** Day of the commercial 30-day month: the 31st counts as the 30th, and the last day of February closes the month. */
const commercialDay = (iso: string) => (isLastDayOfFeb(iso) ? 30 : Math.min(30, Number(iso.slice(8, 10))));

/** Days between two dates, both included, on the 360-day commercial calendar used for payroll. */
export function days360(a: string, b: string): number {
  if (b < a) return 0;
  const [y1, m1] = a.split('-').map(Number);
  const [y2, m2] = b.split('-').map(Number);
  let d1 = commercialDay(a);
  const d2 = commercialDay(b);
  if (Number(a.slice(8, 10)) === 31) d1 = 31; // starting on the 31st adds nothing to that month
  return Math.max(0, (y2 - y1) * 360 + (m2 - m1) * 30 + (d2 - d1) + 1);
}

/** The values in force on a date (the latest row with validFrom ≤ date). */
export function payrollParamsAt(sets: Pick<PayrollParameters, 'validFrom' | 'values'>[], date: string): PayrollValues | null {
  let best: { validFrom: string; values: PayrollValues } | null = null;
  for (const s of sets) if (s.validFrom <= date && (!best || s.validFrom > best.validFrom)) best = s;
  return best?.values ?? null;
}

/** Biweekly periods: 1–15 and 16–end of month. Monthly: the whole month. */
export function periodBounds(kind: 'biweekly' | 'monthly', anyDate: string): { start: string; end: string } {
  const [y, m, d] = anyDate.split('-').map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const ym = `${y}-${String(m).padStart(2, '0')}`;
  if (kind === 'monthly') return { start: `${ym}-01`, end: `${ym}-${last}` };
  return d <= 15 ? { start: `${ym}-01`, end: `${ym}-15` } : { start: `${ym}-16`, end: `${ym}-${last}` };
}

const SURCHARGE: Record<HourBucket, { label: string; extra: (v: LaborValues) => number; base: boolean }> = {
  // extra = surcharge % over the hour; base = the hour itself is paid on top (overtime, or any hour of an hourly worker).
  ordinaryDay: { label: 'Horas ordinarias diurnas', extra: () => 0, base: false },
  ordinaryNight: { label: 'Recargo nocturno', extra: (v) => v.nightSurchargePct, base: false },
  holidayDay: { label: 'Recargo dominical/festivo diurno', extra: (v) => v.sundayHolidaySurchargePct, base: false },
  holidayNight: { label: 'Recargo dominical/festivo nocturno', extra: (v) => v.sundayHolidaySurchargePct + v.nightSurchargePct, base: false },
  overtimeDay: { label: 'Hora extra diurna', extra: (v) => v.overtimeDayPct, base: true },
  overtimeNight: { label: 'Hora extra nocturna', extra: (v) => v.overtimeNightPct, base: true },
  overtimeHolidayDay: { label: 'Hora extra dominical/festiva diurna', extra: (v) => v.sundayHolidaySurchargePct + v.overtimeDayPct, base: true },
  overtimeHolidayNight: { label: 'Hora extra dominical/festiva nocturna', extra: (v) => v.sundayHolidaySurchargePct + v.overtimeNightPct, base: true },
};
const BUCKET_CODE: Record<HourBucket, string> = {
  ordinaryDay: 'HOURS_DAY', ordinaryNight: 'NIGHT', holidayDay: 'HOLIDAY_DAY', holidayNight: 'HOLIDAY_NIGHT',
  overtimeDay: 'OT_DAY', overtimeNight: 'OT_NIGHT', overtimeHolidayDay: 'OT_HOLIDAY_DAY', overtimeHolidayNight: 'OT_HOLIDAY_NIGHT',
};

const need = (v: PayrollValues | null, keys: (keyof PayrollValues)[], missing: Set<string>) => {
  for (const k of keys) if (!v || v[k] === null || v[k] === undefined) missing.add(k);
};

// ---------------------------------------------------------------- Pre-payroll of one person
export function computePayroll(input: PayInput, v: PayrollValues | null): PayResult {
  const { employee: e, period } = input;
  const result: PayResult = {
    employeeId: e.id, name: e.name, payKind: input.pay?.payKind ?? null, activeDays: 0, lines: [], ibcMinor: 0,
    totals: { earningsMinor: 0, deductionsMinor: 0, netMinor: 0, employerMinor: 0, provisionsMinor: 0, employerCostMinor: 0 },
    notes: [], missing: [],
  };
  if (e.contractType === 'service_contract') {
    result.excluded = 'Contrato de prestación de servicios: no entra en la nómina (se paga contra cuenta de cobro).';
    return result;
  }
  const missing = new Set<string>();
  const pay = input.pay;
  if (!pay?.payKind) missing.add('payKind');
  else if (pay.payKind === 'monthly' && !pay.salaryMinor) missing.add('salaryMinor');
  else if (pay.payKind === 'hourly' && !pay.hourlyMinor) missing.add('hourlyMinor');
  need(v, ['minWageMonthlyMinor', 'transportAllowanceMonthlyMinor', 'transportCapMinWages', 'monthlyHours', 'healthEmployeePct', 'pensionEmployeePct',
    'solidarityPct', 'solidarityFromMinWages', 'healthEmployerPct', 'pensionEmployerPct', 'ccfPct', 'senaPct', 'icbfPct', 'employerExonerated',
    'exonerationCapMinWages', 'primaPct', 'cesantiasPct', 'cesantiasInterestAnnualPct', 'vacationPct'], missing);
  if (e.contractType === 'informal') result.notes.push('Trabajo sin contrato escrito: la ley lo trata como contrato de trabajo (contrato realidad). Revisar con el contador.');

  // Days this person belonged to the period.
  const from = e.startDate > period.start ? e.startDate : period.start;
  const to = e.endDate && e.endDate < period.end ? e.endDate : period.end;
  const activeDays = Math.min(days360(period.start, period.end), days360(from, to));
  result.activeDays = activeDays;
  if (activeDays <= 0) {
    result.excluded = 'No estuvo vinculado en este periodo.';
    return result;
  }
  if (e.startDate > period.start) result.notes.push(`Ingresó el ${e.startDate}: se liquidan ${activeDays} días.`);
  if (e.endDate && e.endDate < period.end) result.notes.push(`Se retiró el ${e.endDate}: se liquidan ${activeDays} días. La liquidación final se calcula aparte.`);

  const dayKinds = (k: NoveltyKind) => input.novelties.filter((n) => n.kind === k).reduce((a, n) => a + (n.days || 0), 0);
  const sickDays = dayKinds('sick_leave');
  const accidentDays = dayKinds('work_accident');
  const paidLeaveDays = dayKinds('paid_leave');
  const unpaidDays = dayKinds('unpaid_leave');
  const vacationDays = dayKinds('vacation');
  const awayDays = sickDays + accidentDays + paidLeaveDays + unpaidDays + vacationDays;
  if (awayDays > activeDays) result.notes.push('Las novedades suman más días que el periodo: revísalas.');
  if (sickDays) need(v, ['sickPayPct', 'sickEmployerDays'], missing);
  const level = pay?.arlRiskLevel ?? 1;
  if (!pay?.arlRiskLevel) result.notes.push('Sin nivel de riesgo ARL en la ficha: se usa el nivel I.');
  if (!v || v.arlPctByLevel?.[level - 1] === null || v.arlPctByLevel?.[level - 1] === undefined) missing.add(`arlPctByLevel[${level}]`);

  if (missing.size) {
    result.missing = [...missing];
    return result;
  }
  const V = v as { [K in keyof PayrollValues]: NonNullable<PayrollValues[K]> };
  const minWage = V.minWageMonthlyMinor;
  const lines: PayLine[] = [];
  const add = (l: Omit<PayLine, 'amountMinor'> & { amountMinor: number }) => {
    const amountMinor = roundPeso(l.amountMinor);
    if (amountMinor !== 0) lines.push({ ...l, amountMinor });
    return amountMinor;
  };

  const hourly = pay!.payKind === 'hourly';
  const hasWork = input.hours.some((g) => HOUR_BUCKETS.some((b) => g.buckets[b] > 0)) || input.novelties.length > 0;
  if (hourly && !hasWork) {
    result.excluded = 'Pago por hora sin horas ni novedades en este periodo.';
    return result;
  }
  // Monthly-equivalent salary and the value of one ordinary hour.
  const monthlyMinor = hourly ? pay!.hourlyMinor! * V.monthlyHours : pay!.salaryMinor!;
  const hourMinor = hourly ? pay!.hourlyMinor! : pay!.salaryMinor! / V.monthlyHours;
  const dayMinor = monthlyMinor / 30;
  let salarial = 0; // counts for social security and benefits
  let ordinaryPay = 0; // base of the vacation provision

  if (!hourly) {
    const salaryDays = Math.max(0, activeDays - awayDays + paidLeaveDays);
    ordinaryPay += add({
      code: 'SALARY', group: 'earning', label: 'Salario', qty: salaryDays, unit: 'días', baseMinor: monthlyMinor,
      amountMinor: (monthlyMinor * salaryDays) / 30, formula: `${cop(monthlyMinor)} ÷ 30 × ${num(salaryDays)} días`,
    });
    if (paidLeaveDays) result.notes.push(`Incluye ${num(paidLeaveDays)} días de licencia remunerada.`);
    if (unpaidDays) result.notes.push(`Se descuentan ${num(unpaidDays)} días de licencia no remunerada.`);
    for (const a of input.absences) {
      ordinaryPay += add({
        code: 'ABSENCE', group: 'earning', label: `Ausencia sin justificar (${a.date})`, qty: a.minutes / 60, unit: 'h', baseMinor: hourMinor,
        amountMinor: -(hourMinor * a.minutes) / 60, formula: `−${cop(hourMinor)} por hora × ${num(a.minutes / 60)} h (turno programado sin fichaje)`,
      });
    }
  } else if (input.absences.length) {
    result.notes.push(`${input.absences.length} turno(s) programado(s) sin fichaje: no se pagan por ser pago por hora.`);
  }
  salarial += ordinaryPay;

  // Hours from the clock: surcharges for salaried staff (the hour is already in the salary), full hours for hourly staff.
  for (const b of HOUR_BUCKETS) {
    for (const { values, buckets } of input.hours) {
      const minutes = buckets[b] || 0;
      if (!minutes) continue;
      const extra = SURCHARGE[b].extra(values);
      const h = minutes / 60;
      const factor = (hourly || SURCHARGE[b].base ? 1 : 0) + extra / 100;
      if (!factor) continue;
      const label = hourly && !SURCHARGE[b].base && b !== 'ordinaryDay' ? `Horas con ${SURCHARGE[b].label.toLowerCase()}` : SURCHARGE[b].label;
      const amount = add({
        code: BUCKET_CODE[b], group: 'earning', label, qty: h, unit: 'h', baseMinor: hourMinor, ratePct: Math.round(factor * 10000) / 100,
        amountMinor: hourMinor * h * factor,
        formula: `${cop(hourMinor)} por hora × ${num(h)} h × ${num(factor * 100)} %${hourly ? '' : SURCHARGE[b].base ? '' : ' (solo el recargo: la hora ya está en el salario)'}`,
      });
      salarial += amount;
      if (b === 'ordinaryDay' || (hourly && !SURCHARGE[b].base)) ordinaryPay += amount;
    }
  }
  if (!hourly) result.notes.push(`Valor hora: salario ÷ ${V.monthlyHours} h.`);

  if (vacationDays) {
    const amount = add({ code: 'VACATION', group: 'earning', label: 'Vacaciones disfrutadas', qty: vacationDays, unit: 'días', baseMinor: monthlyMinor, amountMinor: (monthlyMinor * vacationDays) / 30, formula: `${cop(monthlyMinor)} ÷ 30 × ${num(vacationDays)} días` });
    salarial += amount;
  }
  if (sickDays) {
    const dailySick = Math.max((dayMinor * V.sickPayPct) / 100, minWage / 30);
    const amount = add({
      code: 'SICK', group: 'earning', label: 'Incapacidad por enfermedad general', qty: sickDays, unit: 'días', baseMinor: dayMinor, ratePct: V.sickPayPct,
      amountMinor: dailySick * sickDays,
      formula: `máx(${cop(dayMinor)} × ${pct(V.sickPayPct)}, salario mínimo ÷ 30) × ${num(sickDays)} días. Días 1–${V.sickEmployerDays} los paga el empleador; desde el ${V.sickEmployerDays + 1} los reconoce la EPS.`,
    });
    salarial += amount;
  }
  if (accidentDays) {
    const amount = add({ code: 'WORK_ACCIDENT', group: 'earning', label: 'Incapacidad laboral (ARL)', qty: accidentDays, unit: 'días', baseMinor: dayMinor, ratePct: 100, amountMinor: dayMinor * accidentDays, formula: `${cop(dayMinor)} × ${num(accidentDays)} días (la reconoce la ARL)` });
    salarial += amount;
  }
  let nonSalarial = 0;
  for (const n of input.novelties.filter((x) => x.kind === 'bonus')) {
    const amount = add({ code: n.salary ? 'BONUS_SALARY' : 'BONUS', group: 'earning', label: n.salary ? 'Bonificación salarial' : 'Bonificación no salarial', amountMinor: n.amountMinor || 0, formula: `${n.description || 'Bonificación'} · soporte: ${n.support}` });
    if (n.salary) salarial += amount;
    else nonSalarial += amount;
  }

  // Transport allowance: whoever earns up to the cap, for the days actually worked.
  let transport = 0;
  if (monthlyMinor <= V.transportCapMinWages * minWage) {
    const days = hourly ? input.daysWithWork : Math.max(0, activeDays - awayDays);
    transport = add({ code: 'TRANSPORT', group: 'earning', label: 'Auxilio de transporte', qty: days, unit: 'días', baseMinor: V.transportAllowanceMonthlyMinor, amountMinor: (V.transportAllowanceMonthlyMinor * days) / 30, formula: `${cop(V.transportAllowanceMonthlyMinor)} ÷ 30 × ${num(days)} días ${hourly ? 'con trabajo registrado' : 'trabajados'}` });
    if (hourly) result.notes.push('Auxilio de transporte de trabajo por horas: proporcional a los días trabajados. Confirmar el criterio con el contador.');
  }

  // Social security base (IBC): salary earnings. Salaried staff never contribute below the minimum wage for the days
  // of the period. Hourly staff contribute on what they earned; the minimum for part-time work is the accountant's call.
  const ibcFloor = hourly ? 0 : (minWage / 30) * Math.max(0, activeDays - unpaidDays);
  const ibc = roundPeso(Math.max(salarial, ibcFloor));
  result.ibcMinor = ibc;
  if (salarial < ibcFloor) result.notes.push('El IBC se subió al salario mínimo proporcional: nadie cotiza por debajo del mínimo.');
  if (hourly && salarial < (minWage / 30) * activeDays) result.notes.push('Trabajo por horas con ingreso menor al mínimo: la cotización mínima (por semanas, Decreto 2616 de 2013, o un salario mínimo) la define el contador; aquí se cotiza sobre lo devengado.');
  const monthlyIbc = activeDays ? (ibc * 30) / activeDays : 0;

  add({ code: 'HEALTH', group: 'deduction', label: 'Salud (empleado)', baseMinor: ibc, ratePct: V.healthEmployeePct, amountMinor: (ibc * V.healthEmployeePct) / 100, formula: `IBC ${cop(ibc)} × ${pct(V.healthEmployeePct)}` });
  add({ code: 'PENSION', group: 'deduction', label: 'Pensión (empleado)', baseMinor: ibc, ratePct: V.pensionEmployeePct, amountMinor: (ibc * V.pensionEmployeePct) / 100, formula: `IBC ${cop(ibc)} × ${pct(V.pensionEmployeePct)}` });
  if (monthlyIbc >= V.solidarityFromMinWages * minWage) {
    add({ code: 'SOLIDARITY', group: 'deduction', label: 'Fondo de solidaridad pensional', baseMinor: ibc, ratePct: V.solidarityPct, amountMinor: (ibc * V.solidarityPct) / 100, formula: `IBC ${cop(ibc)} × ${pct(V.solidarityPct)} (IBC mensual ≥ ${V.solidarityFromMinWages} salarios mínimos)` });
  }
  for (const n of input.novelties.filter((x) => x.kind === 'loan' || x.kind === 'deduction')) {
    add({ code: n.kind === 'loan' ? 'LOAN' : 'DEDUCTION', group: 'deduction', label: n.kind === 'loan' ? 'Cuota de préstamo' : 'Descuento autorizado', amountMinor: n.amountMinor || 0, formula: `${n.description || 'Descuento'} · autorización: ${n.support}` });
  }

  // Employer contributions.
  const exonerated = V.employerExonerated && monthlyMinor < V.exonerationCapMinWages * minWage;
  if (!exonerated) add({ code: 'HEALTH_ER', group: 'employer', label: 'Salud (empleador)', baseMinor: ibc, ratePct: V.healthEmployerPct, amountMinor: (ibc * V.healthEmployerPct) / 100, formula: `IBC ${cop(ibc)} × ${pct(V.healthEmployerPct)}` });
  add({ code: 'PENSION_ER', group: 'employer', label: 'Pensión (empleador)', baseMinor: ibc, ratePct: V.pensionEmployerPct, amountMinor: (ibc * V.pensionEmployerPct) / 100, formula: `IBC ${cop(ibc)} × ${pct(V.pensionEmployerPct)}` });
  const arlPct = V.arlPctByLevel[level - 1] as number;
  add({ code: 'ARL', group: 'employer', label: `ARL (riesgo ${level})`, baseMinor: ibc, ratePct: arlPct, amountMinor: (ibc * arlPct) / 100, formula: `IBC ${cop(ibc)} × ${pct(arlPct)}` });
  add({ code: 'CCF', group: 'employer', label: 'Caja de compensación', baseMinor: ibc, ratePct: V.ccfPct, amountMinor: (ibc * V.ccfPct) / 100, formula: `IBC ${cop(ibc)} × ${pct(V.ccfPct)}` });
  if (!exonerated) {
    add({ code: 'SENA', group: 'employer', label: 'SENA', baseMinor: ibc, ratePct: V.senaPct, amountMinor: (ibc * V.senaPct) / 100, formula: `IBC ${cop(ibc)} × ${pct(V.senaPct)}` });
    add({ code: 'ICBF', group: 'employer', label: 'ICBF', baseMinor: ibc, ratePct: V.icbfPct, amountMinor: (ibc * V.icbfPct) / 100, formula: `IBC ${cop(ibc)} × ${pct(V.icbfPct)}` });
  } else {
    result.notes.push('Exonerado de salud del empleador, SENA e ICBF (art. 114-1 E.T.), según los parámetros.');
  }

  // Benefit provisions: what this period adds to prima, cesantías, their interest and vacations.
  const benefitBase = salarial + transport;
  add({ code: 'PRIMA', group: 'provision', label: 'Prima de servicios', baseMinor: benefitBase, ratePct: V.primaPct, amountMinor: (benefitBase * V.primaPct) / 100, formula: `(salario y recargos ${cop(salarial)} + auxilio ${cop(transport)}) × ${pct(V.primaPct)}` });
  const ces = add({ code: 'CESANTIAS', group: 'provision', label: 'Cesantías', baseMinor: benefitBase, ratePct: V.cesantiasPct, amountMinor: (benefitBase * V.cesantiasPct) / 100, formula: `(salario y recargos ${cop(salarial)} + auxilio ${cop(transport)}) × ${pct(V.cesantiasPct)}` });
  add({ code: 'CESANTIAS_INT', group: 'provision', label: 'Intereses sobre cesantías', baseMinor: ces, ratePct: V.cesantiasInterestAnnualPct, amountMinor: (ces * V.cesantiasInterestAnnualPct) / 100, formula: `cesantías del periodo ${cop(ces)} × ${pct(V.cesantiasInterestAnnualPct)}` });
  add({ code: 'VACATION_PROV', group: 'provision', label: 'Vacaciones', baseMinor: ordinaryPay, ratePct: V.vacationPct, amountMinor: (ordinaryPay * V.vacationPct) / 100, formula: `salario ordinario ${cop(ordinaryPay)} × ${pct(V.vacationPct)}` });

  const sum = (g: LineGroup) => lines.filter((l) => l.group === g).reduce((a, l) => a + l.amountMinor, 0);
  const earnings = sum('earning');
  const deductions = sum('deduction');
  result.lines = lines;
  result.totals = {
    earningsMinor: earnings, deductionsMinor: deductions, netMinor: earnings - deductions,
    employerMinor: sum('employer'), provisionsMinor: sum('provision'), employerCostMinor: earnings + sum('employer') + sum('provision'),
  };
  if (nonSalarial > 0 && nonSalarial > 0.4 * (salarial + nonSalarial)) result.notes.push('Los pagos no salariales pasan del 40 % del total: el exceso debe cotizar (Ley 1393 de 2010, art. 30). Revisar con el contador.');
  if (result.totals.netMinor < 0) result.notes.push('El neto es negativo: revisa los descuentos.');
  return result;
}

// ---------------------------------------------------------------- Termination draft (borrador para el contador)
export const TERMINATION_REASONS = ['resignation', 'just_cause', 'without_just_cause', 'end_of_term', 'mutual'] as const;
export type TerminationReason = (typeof TERMINATION_REASONS)[number];
export interface TerminationInput {
  employee: { id: string; name: string; contractType: string; startDate: string };
  pay: { payKind?: 'monthly' | 'hourly'; salaryMinor?: number; hourlyMinor?: number } | null;
  endDate: string;
  reason: TerminationReason;
  /** Last day already paid in a payroll period. */
  paidThrough: string;
  vacationDaysTaken: number;
  /** Benefits already paid this year (prima of the first semester, cesantías consigned...). */
  primaPaidThisSemesterMinor?: number;
  /** Fixed-term contracts: agreed end date, to estimate the indemnity. */
  contractEndDate?: string | null;
}
export interface TerminationResult {
  lines: PayLine[];
  totalMinor: number;
  notes: string[];
  missing: string[];
}

export function computeTermination(t: TerminationInput, v: PayrollValues | null): TerminationResult {
  const out: TerminationResult = { lines: [], totalMinor: 0, notes: ['Borrador para revisión del contador: no es una liquidación oficial.'], missing: [] };
  const missing = new Set<string>();
  if (!t.pay?.payKind || (t.pay.payKind === 'monthly' && !t.pay.salaryMinor) || (t.pay.payKind === 'hourly' && !t.pay.hourlyMinor)) missing.add('salaryMinor');
  need(v, ['minWageMonthlyMinor', 'transportAllowanceMonthlyMinor', 'transportCapMinWages', 'monthlyHours', 'cesantiasInterestAnnualPct', 'vacationDaysPerYear'], missing);
  if (t.reason === 'without_just_cause' && t.employee.contractType !== 'fixed_term') need(v, ['indemnityFirstYearDays', 'indemnityNextYearsDays', 'indemnityHighFirstYearDays', 'indemnityHighNextYearsDays', 'indemnityHighFromMinWages'], missing);
  if (missing.size) {
    out.missing = [...missing];
    return out;
  }
  const V = v as { [K in keyof PayrollValues]: NonNullable<PayrollValues[K]> };
  const monthly = t.pay!.payKind === 'hourly' ? t.pay!.hourlyMinor! * V.monthlyHours : t.pay!.salaryMinor!;
  if (t.pay!.payKind === 'hourly') out.notes.push(`Pago por hora: se toma como salario mensual ${cop(monthly)} (valor hora × ${V.monthlyHours}). Con salario variable, la base es el promedio del último año: ajústala con el contador.`);
  const transport = monthly <= V.transportCapMinWages * V.minWageMonthlyMinor ? V.transportAllowanceMonthlyMinor : 0;
  const base = monthly + transport;
  const daily = monthly / 30;
  const add = (l: PayLine) => {
    l.amountMinor = roundPeso(l.amountMinor);
    if (l.amountMinor) out.lines.push(l);
  };
  const y = t.endDate.slice(0, 4);
  const semesterStart = t.endDate.slice(5, 7) <= '06' ? `${y}-01-01` : `${y}-07-01`;
  const later = (a: string, b: string) => (a > b ? a : b);

  const pendingDays = days360(t.paidThrough >= t.employee.startDate ? nextDay(t.paidThrough) : t.employee.startDate, t.endDate);
  add({ code: 'PENDING_SALARY', group: 'earning', label: 'Salario pendiente', qty: pendingDays, unit: 'días', baseMinor: monthly, amountMinor: (monthly * pendingDays) / 30, formula: `${cop(monthly)} ÷ 30 × ${pendingDays} días (después del último pago)` });
  if (transport) add({ code: 'PENDING_TRANSPORT', group: 'earning', label: 'Auxilio de transporte pendiente', qty: pendingDays, unit: 'días', baseMinor: transport, amountMinor: (transport * pendingDays) / 30, formula: `${cop(transport)} ÷ 30 × ${pendingDays} días` });
  const primaDays = days360(later(semesterStart, t.employee.startDate), t.endDate);
  add({ code: 'PRIMA', group: 'earning', label: 'Prima de servicios proporcional', qty: primaDays, unit: 'días', baseMinor: base, amountMinor: (base * primaDays) / 360 - (t.primaPaidThisSemesterMinor || 0), formula: `${cop(base)} × ${primaDays} días ÷ 360${t.primaPaidThisSemesterMinor ? ` − ya pagado ${cop(t.primaPaidThisSemesterMinor)}` : ''}` });
  const cesDays = days360(later(`${y}-01-01`, t.employee.startDate), t.endDate);
  const ces = roundPeso((base * cesDays) / 360);
  add({ code: 'CESANTIAS', group: 'earning', label: 'Cesantías del año', qty: cesDays, unit: 'días', baseMinor: base, amountMinor: ces, formula: `${cop(base)} × ${cesDays} días ÷ 360` });
  add({ code: 'CESANTIAS_INT', group: 'earning', label: 'Intereses sobre cesantías', qty: cesDays, unit: 'días', baseMinor: ces, amountMinor: (ces * cesDays * V.cesantiasInterestAnnualPct) / 100 / 360, formula: `${cop(ces)} × ${cesDays} días × ${pct(V.cesantiasInterestAnnualPct)} ÷ 360` });
  const totalDays = days360(t.employee.startDate, t.endDate);
  const owed = Math.max(0, (V.vacationDaysPerYear * totalDays) / 360 - t.vacationDaysTaken);
  add({ code: 'VACATION', group: 'earning', label: 'Vacaciones pendientes', qty: Math.round(owed * 100) / 100, unit: 'días', baseMinor: monthly, amountMinor: daily * owed, formula: `${V.vacationDaysPerYear} días por año × ${totalDays} días ÷ 360 − ${t.vacationDaysTaken} disfrutados = ${num(owed)} días × ${cop(daily)}` });
  out.notes.push('Si las cesantías de años anteriores no se consignaron al fondo, deben sumarse (y puede haber sanción): revisar con el contador.');

  if (t.reason === 'without_just_cause') {
    if (t.employee.contractType === 'fixed_term') {
      if (t.contractEndDate && t.contractEndDate > t.endDate) {
        const left = days360(nextDay(t.endDate), t.contractEndDate);
        add({ code: 'INDEMNITY', group: 'earning', label: 'Indemnización (término fijo)', qty: left, unit: 'días', baseMinor: monthly, amountMinor: daily * left, formula: `${cop(daily)} × ${left} días que faltaban del contrato` });
      } else out.notes.push('Término fijo sin fecha pactada de terminación: falta calcular la indemnización.');
    } else {
      const high = monthly >= V.indemnityHighFromMinWages * V.minWageMonthlyMinor;
      const first = high ? V.indemnityHighFirstYearDays : V.indemnityFirstYearDays;
      const next = high ? V.indemnityHighNextYearsDays : V.indemnityNextYearsDays;
      const years = totalDays / 360;
      const days = years <= 1 ? first : first + next * (years - 1);
      add({ code: 'INDEMNITY', group: 'earning', label: 'Indemnización por despido sin justa causa', qty: Math.round(days * 100) / 100, unit: 'días', baseMinor: monthly, amountMinor: daily * days, formula: `${first} días el primer año${years > 1 ? ` + ${next} días × ${num(years - 1)} años adicionales` : ''} = ${num(days)} días × ${cop(daily)}` });
      if (t.employee.contractType === 'informal') out.notes.push('Sin contrato escrito se presume término indefinido.');
    }
  }
  out.totalMinor = out.lines.reduce((a, l) => a + l.amountMinor, 0);
  out.notes.push('No incluye deducciones de salud y pensión sobre el salario pendiente ni retención en la fuente: las aplica el contador.');
  return out;
}

function nextDay(iso: string): string {
  return new Date(Date.parse(`${iso}T12:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
}

/**
 * Starting values. Only percentages that have not changed in years are filled in, each with its source; the minimum
 * wage and the transport allowance are left empty on purpose: the accountant types the ones in force.
 */
export function defaultPayrollParameters(): PayrollParameters[] {
  const common: Omit<PayrollValues, 'monthlyHours'> = {
    minWageMonthlyMinor: null, transportAllowanceMonthlyMinor: null, transportCapMinWages: 2,
    healthEmployeePct: 4, pensionEmployeePct: 4, solidarityPct: 1, solidarityFromMinWages: 4,
    healthEmployerPct: 8.5, pensionEmployerPct: 12, ccfPct: 4, senaPct: 2, icbfPct: 3,
    employerExonerated: null, exonerationCapMinWages: 10,
    arlPctByLevel: [0.522, 1.044, 2.436, 4.35, 6.96],
    primaPct: 8.33, cesantiasPct: 8.33, cesantiasInterestAnnualPct: 12, vacationPct: 4.17,
    sickPayPct: 66.67, sickEmployerDays: 2, vacationDaysPerYear: 15,
    indemnityFirstYearDays: 30, indemnityNextYearsDays: 20, indemnityHighFirstYearDays: 20, indemnityHighNextYearsDays: 15, indemnityHighFromMinWages: 10,
  };
  const source = 'Valores iniciales para que el contador los confirme. Ley 100 de 1993 (salud 12,5 %: 4 % empleado y 8,5 % empleador; pensión 16 %: 4 % y 12 %; FSP 1 % desde 4 SMMLV); Ley 21 de 1982 (caja 4 %, SENA 2 %, ICBF 3 %); art. 114-1 E.T. (exoneración: el contador decide si aplica); Decreto 1772 de 1994 (ARL por riesgo); CST arts. 249, 306 y 186, Ley 52 de 1975 (cesantías, prima, intereses 12 %, 15 días hábiles de vacaciones); CST art. 227 y Decreto 2943 de 2013 (incapacidad: 2/3 del salario, días 1 y 2 a cargo del empleador); CST art. 64 (indemnización). Salario mínimo y auxilio de transporte: VACÍOS, los escribe el contador.';
  return [
    { validFrom: '2025-07-15', values: { ...common, monthlyHours: 220 }, source: `${source} Divisor 220 h = jornada de 44 h semanales (Ley 2101 de 2021).` },
    { validFrom: '2026-07-15', values: { ...common, monthlyHours: 210 }, source: `${source} Divisor 210 h = jornada de 42 h semanales desde el 15/07/2026 (Ley 2101 de 2021).` },
  ];
}
