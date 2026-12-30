// KAONASHI — till (POS) money rules: split and mixed payments, the 4 % card adjustment, change and the cash count.
// Pure functions: the server uses them inside a transaction; the screens use them only to preview.
import { cardAdjustmentMinor } from './business';
import { optionsText } from './modifiers';
import type { CashMovement, CashSession, InvoiceLine, Order, Payment, PaymentMethod, TenderMethod } from './types';
import { TENDER_METHODS } from './types';

export interface TenderInput {
  method: TenderMethod;
  /** Part of the bill's base amount this tender pays (without the card adjustment or the tip). */
  amountMinor: number;
  tipMinor?: number;
  /** Cash only: what the customer handed over. */
  receivedMinor?: number;
  reference?: string;
  label?: string;
}

export interface PlannedTender extends TenderInput {
  tipMinor: number;
  surchargeMinor: number;
  changeMinor?: number;
  /** What actually enters the till for this tender. */
  chargedMinor: number;
}

export type ChargeError = 'NO_TENDERS' | 'INVALID_AMOUNT' | 'OVERPAYMENT' | 'CASH_SHORT' | 'NOTHING_DUE';

/** What the order is worth before card adjustments and tips: menu, discounts, delivery. */
export function orderBaseMinor(order: Pick<Order, 'totalMinor' | 'serviceChargeMinor' | 'tipMinor'>): number {
  return order.totalMinor - (order.serviceChargeMinor || 0) - (order.tipMinor || 0);
}

/** Base still unpaid, given the payments already recorded for the order (refunds do not reopen the bill). */
export function baseDueMinor(order: Pick<Order, 'totalMinor' | 'serviceChargeMinor' | 'tipMinor'>, payments: Pick<Payment, 'amountMinor' | 'kind'>[]): number {
  const paid = payments.filter((p) => p.kind === 'charge').reduce((a, p) => a + p.amountMinor, 0);
  return Math.max(0, orderBaseMinor(order) - paid);
}

/** Checks a charge (one or several tenders) against what is due and computes adjustment, tip and change. */
export function planCharge(dueMinor: number, tenders: TenderInput[]): { ok: true; tenders: PlannedTender[]; paidMinor: number; remainingMinor: number } | { ok: false; error: ChargeError } {
  if (dueMinor <= 0) return { ok: false, error: 'NOTHING_DUE' };
  if (!tenders.length) return { ok: false, error: 'NO_TENDERS' };
  const out: PlannedTender[] = [];
  for (const t of tenders) {
    const tip = t.tipMinor ?? 0;
    if (!Number.isInteger(t.amountMinor) || t.amountMinor <= 0 || !Number.isInteger(tip) || tip < 0) return { ok: false, error: 'INVALID_AMOUNT' };
    if (!TENDER_METHODS.includes(t.method)) return { ok: false, error: 'INVALID_AMOUNT' };
    const surchargeMinor = t.method === 'card' || t.method === 'online' ? cardAdjustmentMinor(t.amountMinor) : 0;
    const chargedMinor = t.amountMinor + surchargeMinor + tip;
    let changeMinor: number | undefined;
    let receivedMinor: number | undefined;
    if (t.method === 'cash') {
      receivedMinor = t.receivedMinor ?? chargedMinor;
      if (!Number.isInteger(receivedMinor) || receivedMinor < chargedMinor) return { ok: false, error: 'CASH_SHORT' };
      changeMinor = receivedMinor - chargedMinor;
    }
    out.push({ ...t, tipMinor: tip, surchargeMinor, chargedMinor, receivedMinor, changeMinor });
  }
  const paidMinor = out.reduce((a, t) => a + t.amountMinor, 0);
  if (paidMinor > dueMinor) return { ok: false, error: 'OVERPAYMENT' };
  return { ok: true, tenders: out, paidMinor, remainingMinor: dueMinor - paidMinor };
}

/** The order's final figures once fully paid: adjustments and tips come from the tenders actually used. */
export function settlementOf(order: Pick<Order, 'totalMinor' | 'serviceChargeMinor' | 'tipMinor'>, payments: Pick<Payment, 'method' | 'surchargeMinor' | 'tipMinor' | 'kind'>[]): { serviceChargeMinor: number; tipMinor: number; totalMinor: number; paymentMethod: PaymentMethod } {
  const charges = payments.filter((p) => p.kind === 'charge');
  const serviceChargeMinor = charges.reduce((a, p) => a + p.surchargeMinor, 0);
  const tipMinor = charges.reduce((a, p) => a + p.tipMinor, 0);
  const methods = [...new Set(charges.map((p) => p.method))];
  return {
    serviceChargeMinor,
    tipMinor,
    totalMinor: orderBaseMinor(order) + serviceChargeMinor + tipMinor,
    paymentMethod: methods.length === 1 ? methods[0] : 'mixed',
  };
}

/** Splits an amount in n parts that add up exactly (the first parts take the leftover pesos). */
export function splitEvenly(totalMinor: number, n: number): number[] {
  const parts = Math.max(1, Math.floor(n));
  const base = Math.floor(totalMinor / parts);
  const extra = totalMinor - base * parts;
  return Array.from({ length: parts }, (_, i) => base + (i < extra ? 1 : 0));
}

export const zeroByMethod = (): Record<TenderMethod, number> => ({ cash: 0, card: 0, qr: 0, transfer: 0, online: 0 });

/**
 * What should be in the till per method at closing.
 * Cash: opening float + cash charged (change already given back) + money put in − money taken out − cash refunds.
 */
export function expectedByMethod(
  session: Pick<CashSession, 'openingFloatMinor'>,
  payments: Pick<Payment, 'method' | 'amountMinor' | 'surchargeMinor' | 'tipMinor'>[],
  movements: Pick<CashMovement, 'kind' | 'amountMinor'>[]
): Record<TenderMethod, number> {
  const out = zeroByMethod();
  out.cash = session.openingFloatMinor;
  for (const p of payments) out[p.method] += p.amountMinor + p.surchargeMinor + p.tipMinor;
  for (const m of movements) out.cash += m.kind === 'in' ? m.amountMinor : -m.amountMinor;
  return out;
}

export function differenceByMethod(counted: Record<TenderMethod, number>, expected: Record<TenderMethod, number>): Record<TenderMethod, number> {
  const out = zeroByMethod();
  for (const m of TENDER_METHODS) out[m] = (counted[m] || 0) - (expected[m] || 0);
  return out;
}

/** Ids are shown only by their last four digits on screens and exports (Ley 1581). */
export function maskDocNumber(doc: string | undefined | null): string {
  const d = String(doc || '').replace(/\s/g, '');
  if (!d) return '';
  return d.length <= 4 ? '••••' : `••••${d.slice(-4)}`;
}

/**
 * Lines for the electronic document of one charge. The whole bill lists the dishes; a part of a split bill is one line.
 * The voluntary tip is not part of the sale and is left out; the card adjustment is its own line.
 */
export function invoiceLinesFor(
  order: Pick<Order, 'orderNumber' | 'items' | 'deliveryFeeMinor' | 'discountMinor'> & { totalMinor: number; serviceChargeMinor: number; tipMinor: number },
  baseMinor: number,
  surchargeMinor: number,
  wholeBill: boolean
): InvoiceLine[] {
  const lines: InvoiceLine[] = [];
  const itemsNet = order.items.reduce((a, i) => a + i.priceMinor * i.qty - (i.discountMinor || 0), 0);
  if (wholeBill && itemsNet + (order.deliveryFeeMinor || 0) === baseMinor) {
    for (const i of order.items) {
      const total = i.priceMinor * i.qty - (i.discountMinor || 0);
      if (total <= 0) continue;
      const options = optionsText(i.selectedModifiers);
      lines.push({ description: options ? `${i.name} (${options})` : i.name, qty: i.qty, unitPriceMinor: Math.round(total / i.qty), totalMinor: total });
    }
    if (order.deliveryFeeMinor > 0) lines.push({ description: 'Entrega', qty: 1, unitPriceMinor: order.deliveryFeeMinor, totalMinor: order.deliveryFeeMinor });
    // Rounding of per-unit prices: the line totals are the truth.
  } else {
    lines.push({ description: `Consumo ${order.orderNumber}${wholeBill ? '' : ' (parte de la cuenta)'}`, qty: 1, unitPriceMinor: baseMinor, totalMinor: baseMinor });
  }
  if (surchargeMinor > 0) lines.push({ description: 'Ajuste pago con tarjeta o en línea (4 %)', qty: 1, unitPriceMinor: surchargeMinor, totalMinor: surchargeMinor });
  return lines;
}
