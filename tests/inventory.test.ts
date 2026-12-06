// Inventory rules without a database: needs per option, sold out by a required choice, average cost, food cost.
import test from 'node:test';
import assert from 'node:assert/strict';
import { availabilityOf, averageCost, dishCostOf, needsFor, starterInventory, starterRecipes, stockState } from '../src/lib/inventory';
import { getSeedData } from '../src/lib/data/seed-data';
import type { InventoryItem, MenuItem, RecipeLine } from '../src/lib/types';

const inv = (sku: string, onHand: number, unitCost = 0, counted = true): InventoryItem => ({
  id: sku, sku, name: sku, unit: 'g', onHand, parLevel: 10, unitCost, perishable: true, shelfLifeDays: 3, supplier: '', lots: [], countedAt: counted ? '2026-12-01T00:00:00Z' : null,
});
const dish = (over: Partial<MenuItem> = {}): MenuItem => ({
  id: 'bao', slug: 'bao', category: 'specials', names: { es: 'Bao', en: 'Bao', ja: 'Bao' }, descriptions: { es: '', en: '', ja: '' }, ingredients: [], allergens: [], dietary: [], spiceLevel: 0,
  isRaw: false, isAlcohol: false, price: 22900, cost: 0, art: { hue: 0, motif: '' }, available: true,
  modifierGroups: [{ id: 'protein', label: { es: 'P', en: 'P', ja: 'P' }, min: 1, max: 1 }],
  modifiers: [{ id: 'protein_pork', name: 'Cerdo', priceMinor: 0, group: 'protein' }, { id: 'protein_chicken', name: 'Pollo', priceMinor: 0, group: 'protein' }],
  ...over,
});
const recipes: RecipeLine[] = [
  { menuItemId: 'bao', sku: 'BUN', qty: 1 },
  { menuItemId: 'bao', sku: 'PORK', qty: 120, modifierId: 'protein_pork' },
  { menuItemId: 'bao', sku: 'CHICKEN', qty: 120, modifierId: 'protein_chicken' },
];

test('needs follow the chosen option only', () => {
  const n = needsFor([{ menuItemId: 'bao', qty: 2, modifierIds: ['protein_chicken'] }], recipes);
  assert.deepEqual(Object.fromEntries(n), { BUN: 2, CHICKEN: 240 });
});

test('one option out leaves the dish on; every option of a required choice out sells it out', () => {
  let a = availabilityOf([dish()], recipes, [inv('BUN', 5), inv('PORK', 50), inv('CHICKEN', 500)]);
  assert.deepEqual(a.bao, { soldOut: false, soldOutModifiers: ['protein_pork'], missing: ['PORK'] });
  a = availabilityOf([dish()], recipes, [inv('BUN', 5), inv('PORK', 50), inv('CHICKEN', 50)]);
  assert.equal(a.bao.soldOut, true);
  a = availabilityOf([dish()], recipes, [inv('BUN', 0.5), inv('PORK', 500), inv('CHICKEN', 500)]);
  assert.equal(a.bao.soldOut, true, 'base item below one portion');
  a = availabilityOf([dish()], recipes, [inv('BUN', 0, 0, false), inv('PORK', 0, 0, false), inv('CHICKEN', 0, 0, false)]);
  assert.equal(a.bao, undefined, 'never counted: never sold out');
});

test('stock state, average cost and food cost', () => {
  assert.equal(stockState(inv('X', 0)), 'out');
  assert.equal(stockState(inv('X', 10)), 'low');
  assert.equal(stockState(inv('X', 11)), 'ok');
  assert.equal(stockState(inv('X', 11, 0, false)), 'untracked');
  assert.equal(averageCost(100, 10, 100, 20), 15);
  assert.equal(averageCost(-50, 10, 100, 20), 20, 'negative stock counts as zero');
  assert.equal(averageCost(100, 0, 100, 20), 20, 'unknown cost takes the new price');
  const c = dishCostOf(dish(), recipes, [inv('BUN', 5, 900), inv('PORK', 1, 25), inv('CHICKEN', 1, 15)]);
  assert.deepEqual(c.variants.map((v) => [v.modifierId, v.costMinor, v.foodCostPct]), [['protein_pork', 3900, 17], ['protein_chicken', 2700, 11.8]]);
  assert.equal(c.incomplete, false);
  assert.equal(dishCostOf(dish(), recipes, [inv('BUN', 5, 900)]).incomplete, true);
});

test('the suggested recipes point at real dishes, options and items', () => {
  const menu = getSeedData().menuItems;
  const byId = new Map(menu.map((m) => [m.id, m]));
  const skus = new Set(starterInventory().map((i) => i.sku));
  for (const r of starterRecipes()) {
    const m = byId.get(r.menuItemId);
    assert.ok(m, `dish ${r.menuItemId}`);
    assert.ok(skus.has(r.sku), `item ${r.sku}`);
    if (r.modifierId) assert.ok((m!.modifiers || []).some((x) => x.id === r.modifierId), `${r.menuItemId} option ${r.modifierId}`);
    assert.ok(r.qty > 0);
  }
  const ids = starterRecipes().map((r) => r.id);
  assert.equal(new Set(ids).size, ids.length, 'unique ids');
});
