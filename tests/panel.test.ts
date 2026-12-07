// Phase 7: the pure pieces of the single panel (blocks of the day, kitchen and delivery times, staff cost spread).
import test from 'node:test';
import assert from 'node:assert/strict';
import { allocateLabor, dayPartOf, DEFAULT_DAYPARTS, deliveryStages, kitchenMinutes, splitByDayPart, stats, share } from '../src/lib/panel';

// Bogotá is UTC-5: 19:30 local on 3 Nov = 00:30Z on 4 Nov.
const local = (date: string, hhmm: string) => new Date(Date.parse(`${date}T${hhmm}:00Z`) + 5 * 3600_000).toISOString();

test('an order belongs to the block and the local day it happened in', () => {
  assert.deepEqual(dayPartOf(local('2026-11-03', '19:30'), DEFAULT_DAYPARTS), { date: '2026-11-03', part: 'noche' });
  assert.deepEqual(dayPartOf(local('2026-11-03', '13:00'), DEFAULT_DAYPARTS), { date: '2026-11-03', part: 'tarde' });
  assert.deepEqual(dayPartOf(local('2026-11-03', '09:00'), DEFAULT_DAYPARTS), { date: '2026-11-03', part: 'fuera' });
  // A block that crosses midnight: 00:30 is still the evening of the day before.
  const late = [{ id: 'noche', label: 'Noche', start: '17:00', end: '01:00' }];
  assert.deepEqual(dayPartOf(local('2026-11-04', '00:30'), late), { date: '2026-11-03', part: 'noche' });
  assert.deepEqual(dayPartOf(local('2026-11-04', '01:30'), late), { date: '2026-11-04', part: 'fuera' });
});

test('worked time is split by block, and what falls outside every block is kept apart', () => {
  const m = splitByDayPart(local('2026-11-03', '11:00'), local('2026-11-03', '21:00'), DEFAULT_DAYPARTS);
  assert.equal(m.get('2026-11-03|tarde'), 300);
  assert.equal(m.get('2026-11-03|noche'), 240);
  assert.equal(m.get('2026-11-03|fuera'), 60);
  // Across midnight with a block that ends at 01:00: everything until 01:00 belongs to the 3rd.
  const late = [{ id: 'noche', label: 'Noche', start: '17:00', end: '01:00' }];
  const x = splitByDayPart(local('2026-11-03', '22:00'), local('2026-11-04', '02:00'), late);
  assert.equal(x.get('2026-11-03|noche'), 180);
  assert.equal(x.get('2026-11-03|fuera'), 60);
  assert.equal(splitByDayPart(local('2026-11-03', '20:00'), local('2026-11-03', '19:00'), DEFAULT_DAYPARTS).size, 0);
});

test('kitchen time goes from received to the last station ready', () => {
  const o = {
    createdAt: local('2026-11-03', '19:29'),
    statusHistory: [{ status: 'received' as const, timestamp: local('2026-11-03', '19:30') }, { status: 'served' as const, timestamp: local('2026-11-03', '20:10') }],
    stationTickets: [
      { id: 'a', orderId: 'o', station: 'kitchen' as const, status: 'ready' as const, readyAt: local('2026-11-03', '19:45') },
      { id: 'b', orderId: 'o', station: 'sushi' as const, status: 'ready' as const, readyAt: local('2026-11-03', '19:52') },
    ],
  };
  assert.equal(kitchenMinutes(o), 22);
  // A station still open: fall back to the first "ready" status.
  assert.equal(kitchenMinutes({ ...o, stationTickets: [o.stationTickets[0], { ...o.stationTickets[1], readyAt: undefined, status: 'started' as const }] }), 40);
  assert.equal(kitchenMinutes({ ...o, statusHistory: [] }), null);
});

test('each stage of an entrega is measured from its notices', () => {
  const s = deliveryStages({
    createdAt: local('2026-11-04', '18:00'),
    delivery: {
      notices: [
        { stage: 'kitchen', at: local('2026-11-04', '18:01'), by: 'x' },
        { stage: 'left', at: local('2026-11-04', '18:30'), by: 'x' },
        { stage: 'arrived', at: local('2026-11-04', '18:40'), by: 'x' },
      ],
      outcome: { kind: 'delivered', at: local('2026-11-04', '18:42'), by: 'x' },
    } as any,
  });
  assert.deepEqual(s, { toKitchen: 1, kitchenToLeft: 29, leftToArrived: 10, arrivedToDone: 2 });
  assert.deepEqual(deliveryStages({ createdAt: local('2026-11-04', '18:00') }), {});
});

test('stats and shares', () => {
  assert.deepEqual(stats([]), { n: 0, avg: null, median: null, p90: null });
  assert.deepEqual(stats([10, 20, 30, 40]), { n: 4, avg: 25, median: 25, p90: 37 });
  assert.equal(share(25, 100), 25);
  assert.equal(share(1, 0), null);
});

test('staff cost is spread over the minutes clocked in each block', () => {
  const minutes = new Map([['e1', new Map([['2026-11-03|noche', 240], ['2026-11-04|tarde', 120]])]]);
  const r = allocateLabor([{ employeeId: 'e1', costMinor: 900_000 }, { employeeId: 'e2', costMinor: 100_000 }], minutes);
  assert.equal(r.byKey.get('2026-11-03|noche'), 600_000);
  assert.equal(r.byKey.get('2026-11-04|tarde'), 300_000);
  assert.equal(r.unassignedMinor, 100_000);
});
