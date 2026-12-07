// KAONASHI — inventory rules: what each sale uses, when a dish runs out, and what a dish costs.
// Pure functions: the server applies them inside a transaction; the screens use them only to preview.
import type { InventoryItem, MenuItem, RecipeLine } from './types';

export const INVENTORY_UNITS = ['g', 'kg', 'ml', 'L', 'u'] as const;

/** Quantities keep three decimals (grams of a kilo, millilitres of a litre). */
export const round3 = (n: number) => Math.round(n * 1000) / 1000;

export interface SoldLine {
  menuItemId: string;
  qty: number;
  modifierIds: string[];
}

/** Quantity of each inventory item (by SKU) that a set of sold dishes uses. */
export function needsFor(lines: SoldLine[], recipes: RecipeLine[]): Map<string, number> {
  const byDish = new Map<string, RecipeLine[]>();
  for (const r of recipes) byDish.set(r.menuItemId, [...(byDish.get(r.menuItemId) || []), r]);
  const out = new Map<string, number>();
  for (const l of lines) {
    for (const r of byDish.get(l.menuItemId) || []) {
      if (r.modifierId && !l.modifierIds.includes(r.modifierId)) continue;
      out.set(r.sku, round3((out.get(r.sku) || 0) + r.qty * l.qty));
    }
  }
  return out;
}

/** Only an item with a physical count is trusted to mark dishes as sold out or to raise alerts. */
export const isTracked = (i: Pick<InventoryItem, 'countedAt' | 'active'>) => Boolean(i.countedAt) && i.active !== false;

export type StockState = 'untracked' | 'ok' | 'low' | 'out';
export function stockState(i: Pick<InventoryItem, 'countedAt' | 'active' | 'onHand' | 'parLevel'>): StockState {
  if (!isTracked(i)) return 'untracked';
  if (i.onHand <= 0) return 'out';
  if (i.onHand <= i.parLevel) return 'low';
  return 'ok';
}

export interface DishAvailability {
  soldOut: boolean;
  /** Options that cannot be served right now (for example beef when there is no beef). */
  soldOutModifiers: string[];
  /** Names of the inventory items that ran out. */
  missing: string[];
}

/**
 * A dish is "sold out today" when a tracked item it always uses has less than one portion,
 * or when every option of a required choice is out. An option is out when one portion of it cannot be made.
 */
export function availabilityOf(menu: MenuItem[], recipes: RecipeLine[], inventory: InventoryItem[]): Record<string, DishAvailability> {
  const stock = new Map(inventory.filter(isTracked).map((i) => [i.sku, i]));
  const out: Record<string, DishAvailability> = {};
  for (const m of menu) {
    const lines = recipes.filter((r) => r.menuItemId === m.id);
    if (!lines.length) continue;
    const base = new Map<string, number>();
    for (const r of lines) if (!r.modifierId) base.set(r.sku, (base.get(r.sku) || 0) + r.qty);
    const missing = new Set<string>();
    let soldOut = false;
    for (const [sku, qty] of base) {
      const i = stock.get(sku);
      if (i && i.onHand < qty) {
        soldOut = true;
        missing.add(i.name);
      }
    }
    const soldOutModifiers: string[] = [];
    for (const mod of m.modifiers || []) {
      const extra = lines.filter((r) => r.modifierId === mod.id);
      for (const r of extra) {
        const i = stock.get(r.sku);
        if (i && i.onHand < (base.get(r.sku) || 0) + r.qty) {
          soldOutModifiers.push(mod.id);
          missing.add(i.name);
          break;
        }
      }
    }
    for (const g of m.modifierGroups || []) {
      if (g.min < 1) continue;
      const opts = (m.modifiers || []).filter((x) => x.group === g.id);
      if (opts.length && opts.every((x) => soldOutModifiers.includes(x.id))) soldOut = true;
    }
    if (soldOut || soldOutModifiers.length) out[m.id] = { soldOut, soldOutModifiers, missing: [...missing] };
  }
  return out;
}

/** New average cost after a purchase. Stock below zero counts as zero; stock of unknown cost takes the new price. */
export function averageCost(onHand: number, unitCost: number, qty: number, purchaseUnitCost: number): number {
  if (!(unitCost > 0)) return purchaseUnitCost;
  const prior = Math.max(0, onHand);
  const total = prior + qty;
  if (total <= 0) return purchaseUnitCost;
  return Math.round(((prior * unitCost + qty * purchaseUnitCost) / total) * 100) / 100;
}

export interface DishCostVariant {
  /** Option that changes the recipe (empty for the dish as it comes). */
  modifierId: string | null;
  label: string;
  priceMinor: number;
  costMinor: number;
  /** Cost as a share of the menu price (0–100), null without price or cost. */
  foodCostPct: number | null;
}

export interface DishCost {
  menuItemId: string;
  hasRecipe: boolean;
  /** Some ingredient has no known cost yet (no purchase recorded). */
  incomplete: boolean;
  variants: DishCostVariant[];
}

/**
 * Cost of one portion from the recipe and the average cost of each item. When a required choice
 * changes the recipe (protein, classic or tempura, roll), each option is its own variant.
 */
export function dishCostOf(m: MenuItem, recipes: RecipeLine[], inventory: InventoryItem[]): DishCost {
  const bySku = new Map(inventory.map((i) => [i.sku, i]));
  const lines = recipes.filter((r) => r.menuItemId === m.id);
  let incomplete = false;
  const costOf = (ls: RecipeLine[]) =>
    ls.reduce((a, r) => {
      const i = bySku.get(r.sku);
      if (!i || !(i.unitCost > 0)) incomplete = true;
      return a + r.qty * (i?.unitCost || 0);
    }, 0);
  const base = costOf(lines.filter((r) => !r.modifierId));
  const pct = (cost: number, price: number) => (price > 0 && cost > 0 ? Math.round((cost / price) * 1000) / 10 : null);
  const group = (m.modifierGroups || []).find((g) => g.min >= 1 && (m.modifiers || []).some((x) => x.group === g.id && lines.some((r) => r.modifierId === x.id)));
  const variants: DishCostVariant[] = group
    ? (m.modifiers || [])
        .filter((x) => x.group === group.id)
        .map((x) => {
          const cost = Math.round(base + costOf(lines.filter((r) => r.modifierId === x.id)));
          const price = m.price + (x.priceMinor || 0);
          return { modifierId: x.id, label: x.name, priceMinor: price, costMinor: cost, foodCostPct: pct(cost, price) };
        })
    : [{ modifierId: null, label: '', priceMinor: m.price, costMinor: Math.round(base), foodCostPct: pct(base, m.price) }];
  return { menuItemId: m.id, hasRecipe: lines.length > 0, incomplete: lines.length > 0 && incomplete, variants };
}

// ---------------------------------------------------------------------------- Suggested starting catalog
// Quantities are a first estimate for the kitchen to correct; costs start empty until the first purchase.

const it = (sku: string, name: string, unit: string, parLevel: number, perishable: boolean, shelfLifeDays: number): Omit<InventoryItem, 'restaurantId'> => ({
  id: `inv_${sku.toLowerCase().replace(/[^a-z0-9]+/g, '_')}`, sku, name, unit, onHand: 0, parLevel, unitCost: 0, perishable, shelfLifeDays, supplier: '', lots: [], countedAt: null, active: true,
});

export function starterInventory(): Omit<InventoryItem, 'restaurantId'>[] {
  return [
    it('BROTH', 'Caldo tonkotsu-miso (de la casa)', 'ml', 5000, true, 3),
    it('NOODLES', 'Fideos artesanales', 'g', 2000, true, 4),
    it('EGG', 'Huevos (nitamago)', 'u', 12, true, 10),
    it('PORK', 'Cerdo', 'g', 1500, true, 5),
    it('PORK-BELLY', 'Panceta de cerdo (chashu)', 'g', 1000, true, 5),
    it('CHICKEN', 'Pollo', 'g', 1500, true, 4),
    it('BEEF', 'Res', 'g', 1000, true, 5),
    it('WINGS', 'Alitas de pollo', 'u', 32, true, 4),
    it('SHRIMP', 'Camarón', 'g', 1000, true, 3),
    it('SQUID', 'Calamar', 'g', 800, true, 3),
    it('SALMON', 'Salmón', 'g', 500, true, 3),
    it('TUNA', 'Atún', 'g', 500, true, 3),
    it('RICE-SUSHI', 'Arroz para sushi', 'g', 2000, false, 180),
    it('MOCHI-FLOUR', 'Harina de arroz glutinoso', 'g', 1000, false, 120),
    it('LEMON', 'Limón', 'g', 1000, true, 10),
    it('CORONA', 'Cerveza Corona', 'u', 12, false, 180),
    it('TSINGTAO', 'Cerveza Tsingtao', 'u', 12, false, 180),
    it('COCA-COLA', 'Coca-Cola 400 ml', 'u', 12, false, 180),
  ];
}

/** Recipe lines for the 2026-I menu. Choices that change the recipe (protein, roll, portion) are their own lines. */
export function starterRecipes(): Omit<RecipeLine, 'restaurantId'>[] {
  const out: Omit<RecipeLine, 'restaurantId'>[] = [];
  // A dish that uses an item twice (the shrimp of the roll and of the gyozas) keeps one line with the sum.
  const add = (menuItemId: string, sku: string, qty: number, modifierId: string | null = null) => {
    const id = `rcp_${menuItemId}_${sku}${modifierId ? `_${modifierId}` : ''}`;
    const prev = out.find((r) => r.id === id);
    if (prev) prev.qty = round3(prev.qty + qty);
    else out.push({ id, menuItemId, sku, qty: round3(qty), modifierId });
  };
  const bowl = (id: string, n = 1) => {
    add(id, 'BROTH', 450 * n);
    add(id, 'NOODLES', 140 * n);
    add(id, 'EGG', 1 * n);
  };
  const protein = (id: string, grams: number, withBeef = false) => {
    add(id, 'PORK', grams, 'protein_pork');
    add(id, 'CHICKEN', grams, 'protein_chicken');
    if (withBeef) add(id, 'BEEF', grams, 'protein_beef');
  };
  const roll = (id: string) => {
    add(id, 'RICE-SUSHI', 200);
    add(id, 'SHRIMP', 60);
  };
  // Ramen
  for (const r of ['ramen_kodama', 'ramen_mononoke', 'ramen_chihiro', 'ramen_kaonashi', 'ramen_porco_pagot']) bowl(r);
  protein('ramen_kodama', 120, true);
  add('ramen_mononoke', 'BEEF', 50); add('ramen_mononoke', 'PORK', 50); add('ramen_mononoke', 'CHICKEN', 50);
  add('ramen_chihiro', 'SHRIMP', 70); add('ramen_chihiro', 'SQUID', 50);
  add('ramen_kaonashi', 'PORK', 40); add('ramen_kaonashi', 'CHICKEN', 40); add('ramen_kaonashi', 'SHRIMP', 50); add('ramen_kaonashi', 'SQUID', 40);
  add('ramen_porco_pagot', 'PORK-BELLY', 140);
  // Starters
  add('dish_gyozas_nausicaa', 'PORK', 60); add('dish_gyozas_nausicaa', 'SHRIMP', 30);
  add('dish_rabas_fujimoto', 'SQUID', 100); add('dish_rabas_fujimoto', 'SHRIMP', 80);
  add('dish_alitas_howl', 'WINGS', 8, 'portion_8'); add('dish_alitas_howl', 'WINGS', 16, 'portion_16');
  // Sushi (10 pieces)
  for (const s of ['dish_calcifer_maki', 'dish_boh_maki', 'dish_nabo_maki', 'dish_haku_maki']) add(s, 'RICE-SUSHI', 200);
  add('dish_calcifer_maki', 'SHRIMP', 60); add('dish_boh_maki', 'SHRIMP', 60);
  add('dish_nabo_maki', 'SALMON', 90); add('dish_haku_maki', 'TUNA', 90);
  // Specials and desserts
  add('dish_arroz_porco_rosso', 'SHRIMP', 60); add('dish_arroz_porco_rosso', 'SQUID', 50); add('dish_arroz_porco_rosso', 'CHICKEN', 50); add('dish_arroz_porco_rosso', 'PORK', 50);
  protein('dish_totoro_bao', 120);
  add('dish_mochis', 'MOCHI-FLOUR', 120);
  // Shared rituals
  roll('combo_sushi_gyozas'); add('combo_sushi_gyozas', 'PORK', 60); add('combo_sushi_gyozas', 'SHRIMP', 30);
  bowl('combo_mononoke_rabas'); add('combo_mononoke_rabas', 'BEEF', 50); add('combo_mononoke_rabas', 'PORK', 50); add('combo_mononoke_rabas', 'CHICKEN', 50); add('combo_mononoke_rabas', 'SQUID', 100); add('combo_mononoke_rabas', 'SHRIMP', 80);
  add('combo_porco_alitas', 'WINGS', 8); add('combo_porco_alitas', 'SHRIMP', 60); add('combo_porco_alitas', 'SQUID', 50); add('combo_porco_alitas', 'CHICKEN', 50); add('combo_porco_alitas', 'PORK', 50);
  add('combo_totoro_alitas', 'WINGS', 8); protein('combo_totoro_alitas', 240); add('combo_totoro_alitas', 'MOCHI-FLOUR', 60);
  roll('combo_sushi_kodama'); bowl('combo_sushi_kodama', 2); protein('combo_sushi_kodama', 240);
  add('combo_banquete_porco', 'WINGS', 16); add('combo_banquete_porco', 'SQUID', 150); add('combo_banquete_porco', 'SHRIMP', 140); add('combo_banquete_porco', 'CHICKEN', 50); add('combo_banquete_porco', 'PORK', 50); add('combo_banquete_porco', 'MOCHI-FLOUR', 120);
  bowl('combo_ritual_kodama', 4); protein('combo_ritual_kodama', 480); add('combo_ritual_kodama', 'SQUID', 100); add('combo_ritual_kodama', 'PORK', 60); add('combo_ritual_kodama', 'SHRIMP', 110); add('combo_ritual_kodama', 'MOCHI-FLOUR', 120);
  // Lemonades, alone or in the rituals (one, two or four glasses)
  for (const l of ['drink_limonada', 'drink_limonada_coco', 'drink_limonada_hierbabuena', 'drink_limonada_cerezada']) add(l, 'LEMON', 80);
  for (const [c, n] of [['combo_sushi_gyozas', 1], ['combo_mononoke_rabas', 1], ['combo_porco_alitas', 2], ['combo_totoro_alitas', 2], ['combo_sushi_kodama', 2], ['combo_banquete_porco', 4], ['combo_ritual_kodama', 4]] as const) add(c, 'LEMON', 80 * n);
  // Drinks bought ready
  add('drink_corona', 'CORONA', 1); add('drink_tsingtao', 'TSINGTAO', 1); add('drink_coca_cola', 'COCA-COLA', 1);
  return out;
}
