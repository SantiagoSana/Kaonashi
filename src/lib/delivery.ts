// KAONASHI — delivery policy ("Tiempos humanos"): pure functions shared by the server, the UI and the tests.
// Every number the policy uses (radius, fee, wait) comes from RestaurantSettings, never from the browser.
import type { DeliveryInfo, Order, RestaurantSettings } from './types';

/** Bump this when the text of /tiempos-humanos changes: orders keep the version their customer accepted. */
export const DELIVERY_POLICY_VERSION = '2026-12-06';

export interface GeoPoint {
  lat: number;
  lng: number;
}

export function isValidPoint(p: unknown): p is GeoPoint {
  const g = p as GeoPoint;
  return !!g && Number.isFinite(g.lat) && Number.isFinite(g.lng) && Math.abs(g.lat) <= 90 && Math.abs(g.lng) <= 180;
}

/** Straight-line (great-circle) distance in metres. Streets make the real route a bit longer. */
export function haversineMeters(a: GeoPoint, b: GeoPoint): number {
  const R = 6371008.8;
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

export interface DeliveryQuote {
  mode: 'own' | 'uber';
  /** Rounded to 10 m: the customer's exact coordinates are never stored. */
  distanceM: number;
  /** What Kaonashi charges in the order. Uber Envíos is quoted and paid in the Uber app, so it is 0 here. */
  feeMinor: number;
  cashAllowed: boolean;
}

export type QuoteError = 'OUT_OF_RANGE';

export function quoteDelivery(settings: Pick<RestaurantSettings, 'origin' | 'nearRadiusM' | 'nearFeeMinor' | 'maxDistanceM'>, to: GeoPoint): DeliveryQuote | QuoteError {
  const distanceM = Math.round(haversineMeters(settings.origin, to) / 10) * 10;
  if (settings.maxDistanceM && distanceM > settings.maxDistanceM) return 'OUT_OF_RANGE';
  return quoteForDistance(settings, distanceM);
}

/** Used when staff types the distance (orders taken by phone or WhatsApp, without coordinates). */
export function quoteForDistance(settings: Pick<RestaurantSettings, 'nearRadiusM' | 'nearFeeMinor'>, distanceM: number): DeliveryQuote {
  const near = distanceM <= settings.nearRadiusM;
  return { mode: near ? 'own' : 'uber', distanceM, feeMinor: near ? settings.nearFeeMinor : 0, cashAllowed: near };
}

export type DeliveryStage = 'kitchen' | 'left' | 'arrived';

/** Where a delivery order stands, for the three notices. */
export function deliveryStage(order: Pick<Order, 'status' | 'delivery'>): DeliveryStage | 'pending' | 'done' {
  if (order.delivery?.outcome) return 'done';
  if (['delivered', 'completed', 'cancelled', 'refunded'].includes(order.status)) return 'done';
  if (order.delivery?.arrivedAt) return 'arrived';
  if (order.status === 'out_for_delivery') return 'left';
  if (['received', 'preparing', 'quality_check'].includes(order.status)) return 'kitchen';
  return 'pending';
}

/** Seconds left of the wait at the destination; 0 once the wait is over. null if the courier has not arrived. */
export function waitSecondsLeft(delivery: Pick<DeliveryInfo, 'arrivedAt' | 'waitMinutes'> | undefined, now = Date.now()): number | null {
  if (!delivery?.arrivedAt) return null;
  const end = new Date(delivery.arrivedAt).getTime() + delivery.waitMinutes * 60000;
  return Math.max(0, Math.ceil((end - now) / 1000));
}

export type NoResponseResolution = 'resend_paid' | 'pickup_refund_fee' | 'refund_50';

/**
 * Money for each way out when nobody answered, all computed here (server side):
 * - resend_paid: a new delivery, charged again (own fee; Uber's new value is paid in the Uber app).
 * - pickup_refund_fee: the customer collects at the restaurant and gets the delivery value back.
 * - refund_50: half of the order total goes back.
 */
export function resolutionAmounts(
  order: Pick<Order, 'totalMinor' | 'deliveryFeeMinor'> & { delivery?: Pick<DeliveryInfo, 'mode' | 'feeMinor'> },
  resolution: NoResponseResolution,
  uberFeeMinor = 0
): { refundMinor: number; extraChargeMinor: number } {
  const ownFee = order.delivery?.mode === 'own' ? order.delivery.feeMinor : 0;
  switch (resolution) {
    case 'resend_paid':
      return { refundMinor: 0, extraChargeMinor: ownFee };
    case 'pickup_refund_fee':
      return { refundMinor: order.delivery?.mode === 'own' ? ownFee : Math.max(0, Math.round(uberFeeMinor)), extraChargeMinor: 0 };
    case 'refund_50':
      return { refundMinor: Math.round(order.totalMinor / 2), extraChargeMinor: 0 };
  }
}

/** wa.me link: opens WhatsApp with the message ready; a person presses send. */
export function whatsappLink(phone: string, text: string): string {
  let digits = (phone || '').replace(/\D/g, '');
  if (digits.length === 10 && digits.startsWith('3')) digits = `57${digits}`; // Colombian mobile without country code
  return `https://wa.me/${digits}?text=${encodeURIComponent(text)}`;
}

export function fillTemplate(template: string, vars: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m));
}
