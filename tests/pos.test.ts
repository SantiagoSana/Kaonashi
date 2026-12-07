// Till (POS) money rules: split and mixed payments, card adjustment, change, cash count, masking, invoice lines.
import test from 'node:test';
import assert from 'node:assert/strict';
import { baseDueMinor, planCharge, settlementOf, splitEvenly, expectedByMethod, differenceByMethod, maskDocNumber, invoiceLinesFor, orderBaseMinor } from '../src/lib/pos';

test('mixed payment: card carries 4 %, cash gives change, tips stay apart', () => {
  const r = planCharge(100000, [
    { method: 'card', amountMinor: 60000, tipMinor: 5000 },
    { method: 'cash', amountMinor: 40000, receivedMinor: 50000 },
  ]);
  assert.ok(r.ok);
  if (!r.ok) return;
  assert.equal(r.tenders[0].surchargeMinor, 2400);
  assert.equal(r.tenders[0].chargedMinor, 67400);
  assert.equal(r.tenders[1].surchargeMinor, 0);
  assert.equal(r.tenders[1].changeMinor, 10000);
  assert.equal(r.remainingMinor, 0);
});

test('charge errors', () => {
  assert.deepEqual(planCharge(0, [{ method: 'cash', amountMinor: 1 }]), { ok: false, error: 'NOTHING_DUE' });
  assert.deepEqual(planCharge(100, []), { ok: false, error: 'NO_TENDERS' });
  assert.deepEqual(planCharge(100, [{ method: 'qr', amountMinor: 101 }]), { ok: false, error: 'OVERPAYMENT' });
  assert.deepEqual(planCharge(100, [{ method: 'cash', amountMinor: 100, receivedMinor: 90 }]), { ok: false, error: 'CASH_SHORT' });
  assert.deepEqual(planCharge(100, [{ method: 'card', amountMinor: -5 }]), { ok: false, error: 'INVALID_AMOUNT' });
  assert.deepEqual(planCharge(100, [{ method: 'card', amountMinor: 10.5 }]), { ok: false, error: 'INVALID_AMOUNT' });
  assert.deepEqual(planCharge(100, [{ method: 'bitcoin' as any, amountMinor: 10 }]), { ok: false, error: 'INVALID_AMOUNT' });
});

test('split bill: partial charges leave a balance; settlement recomputes the order total', () => {
  const order = { totalMinor: 34216, serviceChargeMinor: 1316, tipMinor: 0 }; // created as card: base 32900
  assert.equal(orderBaseMinor(order), 32900);
  const parts = splitEvenly(32900, 3);
  assert.deepEqual(parts, [10967, 10967, 10966]);
  const paid = [
    { kind: 'charge' as const, method: 'cash' as const, amountMinor: parts[0], surchargeMinor: 0, tipMinor: 0 },
    { kind: 'charge' as const, method: 'card' as const, amountMinor: parts[1], surchargeMinor: 439, tipMinor: 1000 },
  ];
  assert.equal(baseDueMinor(order, paid), parts[2]);
  const all = [...paid, { kind: 'charge' as const, method: 'qr' as const, amountMinor: parts[2], surchargeMinor: 0, tipMinor: 0 }];
  assert.equal(baseDueMinor(order, all), 0);
  assert.deepEqual(settlementOf(order, all), { serviceChargeMinor: 439, tipMinor: 1000, totalMinor: 32900 + 439 + 1000, paymentMethod: 'mixed' });
  // A refund does not reopen the bill.
  assert.equal(baseDueMinor(order, [...all, { kind: 'refund', amountMinor: -5000 }]), 0);
});

test('cash count: float + cash − change + movements; differences per method', () => {
  const expected = expectedByMethod(
    { openingFloatMinor: 100000 },
    [
      { method: 'cash', amountMinor: 30900, surchargeMinor: 0, tipMinor: 2000 },
      { method: 'card', amountMinor: 50000, surchargeMinor: 2000, tipMinor: 0 },
      { method: 'cash', amountMinor: -10000, surchargeMinor: 0, tipMinor: 0 },
      { method: 'transfer', amountMinor: 20000, surchargeMinor: 0, tipMinor: 0 },
    ],
    [{ kind: 'out', amountMinor: 15000 }, { kind: 'in', amountMinor: 5000 }]
  );
  assert.deepEqual(expected, { cash: 100000 + 32900 - 10000 - 15000 + 5000, card: 52000, qr: 0, transfer: 20000, online: 0 });
  assert.deepEqual(differenceByMethod({ cash: 112000, card: 52000, qr: 0, transfer: 20000, online: 0 }, expected), { cash: -900, card: 0, qr: 0, transfer: 0, online: 0 });
});

test('ids are masked', () => {
  assert.equal(maskDocNumber('1023456789'), '••••6789');
  assert.equal(maskDocNumber('123'), '••••');
  assert.equal(maskDocNumber(''), '');
});

test('invoice lines add up to the document total', () => {
  const order = { orderNumber: 'KNS-5001', items: [{ name: 'Ramen Kodama', priceMinor: 30900, qty: 2, discountMinor: 0 }, { name: 'Mochis', priceMinor: 22900, qty: 1, discountMinor: 2900 }] as any, deliveryFeeMinor: 2000, discountMinor: 2900, totalMinor: 83800, serviceChargeMinor: 0, tipMinor: 0 };
  const whole = invoiceLinesFor(order, 83800, 3352, true);
  assert.equal(whole.reduce((s, l) => s + l.totalMinor, 0), 83800 + 3352);
  assert.equal(whole.length, 4);
  const part = invoiceLinesFor(order, 20000, 0, false);
  assert.deepEqual(part.map((l) => l.totalMinor), [20000]);
  assert.match(part[0].description, /parte de la cuenta/);
});
