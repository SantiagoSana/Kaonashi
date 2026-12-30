// Dish choices (broth heat, protein, tempura or classic, mochi fillings...).
import type { MenuItem, MenuModifier } from './types';

export type SelectedModifier = { id: string; name: string; priceMinor: number };

/**
 * Turns the modifier ids a client sent into the dish's own modifiers (name and price from the menu),
 * dropping unknown ids, keeping at most `max` per group and filling every required group that was
 * left empty with its first option. Used by the server; the client uses it to preview prices.
 */
export function resolveModifiers(item: MenuItem, ids: string[]): SelectedModifier[] {
  const all = item.modifiers || [];
  const picked: MenuModifier[] = [];
  for (const id of [...new Set(ids)]) {
    const mod = all.find((x) => x.id === id);
    if (mod) picked.push(mod);
  }
  const out: MenuModifier[] = [];
  const groups = item.modifierGroups || [];
  for (const g of groups) {
    const inGroup = picked.filter((x) => x.group === g.id).slice(0, Math.max(1, g.max));
    if (inGroup.length < g.min) {
      const fill = all.filter((x) => x.group === g.id && !inGroup.includes(x)).slice(0, g.min - inGroup.length);
      inGroup.push(...fill);
    }
    out.push(...inGroup);
  }
  // Ungrouped modifiers (legacy flat list) pass through as before.
  out.push(...picked.filter((x) => !x.group || !groups.some((g) => g.id === x.group)));
  return out.map(({ id, name, priceMinor }) => ({ id, name, priceMinor }));
}

/** Stable key so the same dish with different choices becomes a separate cart line. */
export function cartLineKey(itemId: string, mods?: { id: string }[]): string {
  const ids = (mods || []).map((m) => m.id).sort();
  return ids.length ? `${itemId}|${ids.join(',')}` : itemId;
}

/** The dish with a group of another dish added: same choices, same prices, same limits. */
export function copyGroup(target: MenuItem, source: MenuItem, groupId: string): Pick<MenuItem, 'modifierGroups' | 'modifiers'> | 'GROUP_NOT_FOUND' | 'GROUP_ALREADY_THERE' {
  const group = (source.modifierGroups || []).find((g) => g.id === groupId);
  const choices = (source.modifiers || []).filter((m) => m.group === groupId);
  if (!group || !choices.length) return 'GROUP_NOT_FOUND';
  const ids = new Set(choices.map((m) => m.id));
  if ((target.modifierGroups || []).some((g) => g.id === groupId) || (target.modifiers || []).some((m) => ids.has(m.id))) return 'GROUP_ALREADY_THERE';
  return {
    modifierGroups: [...(target.modifierGroups || []), { ...group, copiedFrom: source.id }],
    modifiers: [...(target.modifiers || []), ...choices.map((m) => ({ ...m }))],
  };
}

/** The dish without a group that was copied to it. The groups of the printed menu stay. */
export function removeCopiedGroup(item: MenuItem, groupId: string): Pick<MenuItem, 'modifierGroups' | 'modifiers'> | 'GROUP_NOT_FOUND' | 'GROUP_NOT_COPIED' {
  const group = (item.modifierGroups || []).find((g) => g.id === groupId);
  if (!group) return 'GROUP_NOT_FOUND';
  if (!group.copiedFrom) return 'GROUP_NOT_COPIED';
  return {
    modifierGroups: item.modifierGroups!.filter((g) => g.id !== groupId),
    modifiers: (item.modifiers || []).filter((m) => m.group !== groupId),
  };
}
