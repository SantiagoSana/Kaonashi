// Delivery policy ("Tiempos humanos"): pure functions used by the server and the UI.
import test from 'node:test';
import assert from 'node:assert/strict';
import { haversineMeters, quoteDelivery, quoteForDistance, deliveryStage, waitSecondsLeft, resolutionAmounts, whatsappLink, fillTemplate, isValidPoint } from '../src/lib/delivery';

const settings = { origin: { lat: 4.5914543, lng: -74.1587213 }, nearRadiusM: 800, nearFeeMinor: 2000, maxDistanceM: null as number | null };

test('haversine gives sensible distances', () => {
  assert.equal(haversineMeters(settings.origin, settings.origin), 0);
  // 0.01° of latitude ≈ 1112 m
  const d = haversineMeters(settings.origin, { lat: settings.origin.lat + 0.01, lng: settings.origin.lng });
  assert.ok(d > 1100 && d < 1125, String(d));
});

test('quote: near is own delivery with the fixed fee, far is Uber without cash', () => {
  const near = quoteDelivery(settings, { lat: 4.594, lng: -74.1587 });
  assert.ok(near !== 'OUT_OF_RANGE');
  assert.deepEqual({ ...near, distanceM: near.distanceM % 10 }, { mode: 'own', distanceM: 0, feeMinor: 2000, cashAllowed: true });
  const far = quoteDelivery(settings, { lat: 4.63, lng: -74.12 });
  assert.ok(far !== 'OUT_OF_RANGE');
  assert.equal(far.mode, 'uber');
  assert.equal(far.feeMinor, 0);
  assert.equal(far.cashAllowed, false);
  assert.equal(quoteDelivery({ ...settings, maxDistanceM: 3000 }, { lat: 4.63, lng: -74.12 }), 'OUT_OF_RANGE');
});

test('quote boundary: exactly the radius is still near', () => {
  assert.equal(quoteForDistance(settings, 800).mode, 'own');
  assert.equal(quoteForDistance(settings, 810).mode, 'uber');
});

test('isValidPoint rejects junk', () => {
  assert.ok(isValidPoint({ lat: 4.5, lng: -74 }));
  for (const p of [null, {}, { lat: 'x', lng: 1 }, { lat: 91, lng: 0 }, { lat: 0, lng: 181 }, { lat: NaN, lng: 0 }]) assert.equal(isValidPoint(p), false);
});

test('deliveryStage follows the three notices', () => {
  assert.equal(deliveryStage({ status: 'pending_confirmation' } as any), 'pending');
  assert.equal(deliveryStage({ status: 'preparing' } as any), 'kitchen');
  assert.equal(deliveryStage({ status: 'out_for_delivery' } as any), 'left');
  assert.equal(deliveryStage({ status: 'out_for_delivery', delivery: { arrivedAt: new Date().toISOString() } } as any), 'arrived');
  assert.equal(deliveryStage({ status: 'out_for_delivery', delivery: { outcome: { kind: 'delivered' } } } as any), 'done');
  assert.equal(deliveryStage({ status: 'completed' } as any), 'done');
});

test('waitSecondsLeft counts down and stops at zero', () => {
  const now = Date.parse('2026-12-06T20:00:00Z');
  assert.equal(waitSecondsLeft(undefined, now), null);
  assert.equal(waitSecondsLeft({ waitMinutes: 10 } as any, now), null);
  assert.equal(waitSecondsLeft({ arrivedAt: '2026-12-06T19:55:00Z', waitMinutes: 10 }, now), 300);
  assert.equal(waitSecondsLeft({ arrivedAt: '2026-12-06T19:40:00Z', waitMinutes: 10 }, now), 0);
});

test('resolution amounts are computed from the order, not the client', () => {
  const own = { totalMinor: 34217, deliveryFeeMinor: 2000, delivery: { mode: 'own' as const, feeMinor: 2000 } };
  assert.deepEqual(resolutionAmounts(own, 'resend_paid'), { refundMinor: 0, extraChargeMinor: 2000 });
  assert.deepEqual(resolutionAmounts(own, 'pickup_refund_fee'), { refundMinor: 2000, extraChargeMinor: 0 });
  assert.deepEqual(resolutionAmounts(own, 'refund_50'), { refundMinor: 17109, extraChargeMinor: 0 });
  const uber = { totalMinor: 30900, deliveryFeeMinor: 0, delivery: { mode: 'uber' as const, feeMinor: 0 } };
  assert.deepEqual(resolutionAmounts(uber, 'resend_paid'), { refundMinor: 0, extraChargeMinor: 0 });
  assert.deepEqual(resolutionAmounts(uber, 'pickup_refund_fee', 9500), { refundMinor: 9500, extraChargeMinor: 0 });
  assert.deepEqual(resolutionAmounts(uber, 'pickup_refund_fee', -5), { refundMinor: 0, extraChargeMinor: 0 });
});

test('whatsappLink adds the Colombian prefix and encodes the text', () => {
  assert.equal(whatsappLink('319 397 8815', 'Hola & gracias'), 'https://wa.me/573193978815?text=Hola%20%26%20gracias');
  assert.equal(whatsappLink('+57 319 397 8815', 'x'), 'https://wa.me/573193978815?text=x');
  assert.equal(fillTemplate('Hola {name}, {missing}', { name: 'Ana' }), 'Hola Ana, {missing}');
});
