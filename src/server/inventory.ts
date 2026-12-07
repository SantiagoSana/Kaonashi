// KAONASHI — inventory on the server: every sale takes its ingredients, every cancellation gives them back,
// and each change leaves a line in the inventory ledger. Runs inside the caller's transaction.
import crypto from 'node:crypto';
import type { Store } from './store';
import type { InventoryItem, InventoryMovement, MenuItem, RecipeLine } from '../lib/types';
import { availabilityOf, dishCostOf, isTracked, needsFor, round3, type DishAvailability, type SoldLine } from '../lib/inventory';

type Q = (sql: string, params?: unknown[]) => Promise<{ rows: any[] }>;

export class StockError extends Error {
  constructor(public code: 'ITEM_SOLD_OUT', public missing: string[]) {
    super(code);
  }
}

export async function recipesOf(store: Store, rid: string, q?: Q): Promise<RecipeLine[]> {
  return store.recipeLines.find({ restaurantId: rid }, { limit: 5000 }, q);
}

export async function inventoryOf(store: Store, rid: string, q?: Q): Promise<InventoryItem[]> {
  return store.inventoryItems.find({ restaurantId: rid }, { orderBy: 'name', limit: 2000 }, q);
}

/** Dishes and options that cannot be served right now because an ingredient ran out. */
export async function menuAvailability(store: Store, rid: string, menu: MenuItem[], q?: Q): Promise<Record<string, DishAvailability>> {
  const [recipes, inventory] = await Promise.all([recipesOf(store, rid, q), inventoryOf(store, rid, q)]);
  return availabilityOf(menu, recipes, inventory);
}

function movement(rid: string, item: InventoryItem, m: Omit<InventoryMovement, 'restaurantId' | 'id' | 'itemId' | 'sku' | 'createdAt'> & { createdAt?: string }): InventoryMovement {
  return { restaurantId: rid, id: `imv_${crypto.randomUUID()}`, itemId: item.id, sku: item.sku, createdAt: m.createdAt || new Date().toISOString(), ...m };
}

/**
 * Takes what an order uses. A counted item without enough stock stops the sale (ITEM_SOLD_OUT);
 * an item never counted only records the use, so a new catalog never blocks the menu.
 */
export async function applySale(store: Store, q: Q, rid: string, orderId: string, lines: SoldLine[], by: string): Promise<void> {
  const recipes = await recipesOf(store, rid, q);
  const needs = needsFor(lines, recipes);
  if (!needs.size) return;
  const rows = await q(
    `SELECT data FROM docs WHERE collection = 'inventoryItems' AND data->>'restaurantId' = $1 AND data->>'sku' = ANY($2::text[]) ORDER BY id FOR UPDATE`,
    [rid, [...needs.keys()]]
  );
  const items = rows.rows.map((r) => r.data as InventoryItem).filter((i) => i.active !== false);
  const short = items.filter((i) => isTracked(i) && i.onHand < (needs.get(i.sku) || 0));
  if (short.length) throw new StockError('ITEM_SOLD_OUT', short.map((i) => i.name));
  const nowIso = new Date().toISOString();
  for (const i of items) {
    const used = needs.get(i.sku) || 0;
    if (!used) continue;
    const onHand = round3(i.onHand - used);
    await store.inventoryItems.update(i.id, { onHand, updatedAt: nowIso }, q);
    await store.inventoryMovements.create(movement(rid, i, { kind: 'sale', qtyDelta: -used, onHandAfter: onHand, valueMinor: -Math.round(used * i.unitCost), orderId, createdBy: by, createdAt: nowIso }), q);
  }
}

/** Gives back what a cancelled order took. Safe to call twice: it only reverses what was not reversed yet. */
export async function restoreSale(store: Store, q: Q, rid: string, orderId: string, by: string): Promise<number> {
  const moves = await store.inventoryMovements.find({ restaurantId: rid, orderId }, { limit: 500 }, q);
  const net = new Map<string, number>();
  for (const m of moves) if (m.kind === 'sale' || m.kind === 'sale_reversal') net.set(m.itemId, round3((net.get(m.itemId) || 0) + m.qtyDelta));
  let restored = 0;
  const nowIso = new Date().toISOString();
  for (const [itemId, delta] of net) {
    if (delta >= 0) continue;
    const i = await store.inventoryItems.getForUpdate(itemId, q);
    if (!i) continue;
    const back = -delta;
    const onHand = round3(i.onHand + back);
    await store.inventoryItems.update(i.id, { onHand, updatedAt: nowIso }, q);
    await store.inventoryMovements.create(movement(rid, i, { kind: 'sale_reversal', qtyDelta: back, onHandAfter: onHand, valueMinor: Math.round(back * i.unitCost), orderId, createdBy: by, createdAt: nowIso }), q);
    restored++;
  }
  return restored;
}

/** Keeps each dish's cost (used by the sales analytics) in step with its recipe and the latest purchase prices. */
export async function syncDishCosts(store: Store, q: Q, rid: string): Promise<void> {
  const [recipes, inventory, menu] = await Promise.all([recipesOf(store, rid, q), inventoryOf(store, rid, q), store.menuItems.find({ restaurantId: rid }, {}, q)]);
  for (const m of menu) {
    const c = dishCostOf(m, recipes, inventory);
    if (!c.hasRecipe || c.incomplete) continue;
    const cost = Math.min(...c.variants.map((v) => v.costMinor));
    if (cost > 0 && cost !== m.cost) await store.menuItems.update(m.id, { cost }, q);
  }
}

export { movement as inventoryMovement };
