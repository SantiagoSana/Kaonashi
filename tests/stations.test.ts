// The station tabs of the kitchen screen: which dishes each one shows, and who may call an order ready.
import test from 'node:test';
import assert from 'node:assert/strict';
import { isShared, itemsFor, stationsOf } from '../src/lib/stations';
import { getMenuItems } from '../src/lib/data/seed-data';
import type { Order, OrderItem, OrderStatus } from '../src/lib/types';

const it = (menuItemId: string, station: OrderItem['station']) => ({ menuItemId, station, name: menuItemId, priceMinor: 1, qty: 1, discountMinor: 0 }) as OrderItem;
const roll = it('dish_calcifer_maki', 'sushi');
const ramen = it('ramen_kodama', 'kitchen');
const water = it('drink_agua', 'drinks');
const combo = it('combo_sushi_gyozas', 'kitchen');
const order = (items: OrderItem[], status: OrderStatus = 'received') => ({ status, items }) as Order;
const ids = (o: Order, tab: Parameters<typeof itemsFor>[1]) => itemsFor(o, tab).map((i) => i.menuItemId);

test('each station sees its own dishes and «Todas» sees everything', () => {
  const o = order([roll, ramen, water]);
  assert.deepEqual(ids(o, 'all'), ['dish_calcifer_maki', 'ramen_kodama', 'drink_agua']);
  assert.deepEqual(ids(o, 'sushi'), ['dish_calcifer_maki']);
  assert.deepEqual(ids(o, 'kitchen'), ['ramen_kodama']);
  assert.deepEqual(ids(o, 'drinks'), ['drink_agua']);
  assert.deepEqual(ids(order([ramen]), 'sushi'), []);
});

test('a ritual reaches every station that works on it', () => {
  assert.deepEqual(['sushi', 'kitchen', 'drinks'].map((s) => ids(order([combo]), s as any).length), [1, 1, 1]);
  // Every ritual of the menu is mapped, and the ones with sushi reach the sushi station.
  for (const m of getMenuItems().filter((d) => d.category === 'sharing')) {
    const s = stationsOf({ menuItemId: m.id, station: 'kitchen' });
    assert.ok(s.includes('drinks'), `${m.id} brings lemonade`);
    assert.equal(s.includes('sushi'), /sushi/i.test(m.names.es), m.id);
  }
});

test('the pass shows whole orders once cooked, and the stations let go of them', () => {
  for (const status of ['quality_check', 'ready_for_pickup'] as OrderStatus[]) {
    const o = order([roll, ramen], status);
    assert.equal(ids(o, 'expo').length, 2);
    assert.deepEqual(ids(o, 'sushi'), []);
    assert.equal(ids(o, 'all').length, 2);
  }
  assert.deepEqual(ids(order([roll], 'preparing'), 'expo'), []);
});

test('one station cannot call ready an order another station is cooking', () => {
  assert.equal(isShared(order([roll, ramen]), 'sushi'), true);
  assert.equal(isShared(order([combo]), 'sushi'), true);
  assert.equal(isShared(order([roll]), 'sushi'), false);
  assert.equal(isShared(order([roll, ramen]), 'all'), false);
  assert.equal(isShared(order([roll, ramen], 'quality_check'), 'expo'), false);
});
