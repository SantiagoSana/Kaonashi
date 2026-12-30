import type { KitchenStation, Order, OrderItem } from './types';

/**
 * Shared rituals are stored under one station (hot kitchen), but they bring food from several: with only the stored
 * one, whoever makes the sushi would never see the roll of a «Sushi & Gyozas». Contents as in the printed menu 2026-I.
 */
const RITUAL_STATIONS: Record<string, KitchenStation[]> = {
  combo_sushi_gyozas: ['sushi', 'kitchen', 'drinks'],
  combo_mononoke_rabas: ['kitchen', 'drinks'],
  combo_porco_alitas: ['kitchen', 'drinks'],
  combo_totoro_alitas: ['kitchen', 'drinks'],
  combo_sushi_kodama: ['sushi', 'kitchen', 'drinks'],
  combo_banquete_porco: ['kitchen', 'drinks'],
  combo_ritual_kodama: ['kitchen', 'drinks'],
};

export const stationsOf = (item: Pick<OrderItem, 'menuItemId' | 'station'>): KitchenStation[] => RITUAL_STATIONS[item.menuItemId] || [item.station];

export type StationTab = 'all' | KitchenStation;
export const STATION_TABS: StationTab[] = ['all', 'sushi', 'kitchen', 'drinks', 'expo'];

/** The pass: cooked orders waiting to go out. */
const AT_THE_PASS = ['quality_check', 'ready_for_pickup'];

type KitchenOrder = Pick<Order, 'status' | 'items'>;

/** The dishes of an order that a tab shows. Empty: the order is not for that tab. */
export function itemsFor(order: KitchenOrder, tab: StationTab): OrderItem[] {
  if (tab === 'all') return order.items;
  if (tab === 'expo') return AT_THE_PASS.includes(order.status) ? order.items : [];
  // Once cooked, the order leaves the stations and waits at the pass.
  if (AT_THE_PASS.includes(order.status)) return [];
  return order.items.filter((i) => stationsOf(i).includes(tab));
}

/** True when another station also cooks for this order, so one station alone cannot call it ready. */
export function isShared(order: KitchenOrder, tab: StationTab): boolean {
  if (tab === 'all' || tab === 'expo') return false;
  return order.items.some((i) => stationsOf(i).some((s) => s !== tab));
}
