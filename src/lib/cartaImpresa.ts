// The Japanese of the printed menu 2026-I, and only that: the Ensō menu never shows Japanese the paper does not have.
import type { Locale, MenuItem, MenuModifier } from './types';

/**
 * Japanese printed beside each dish. Two dishes are left out on purpose, because the paper repeats another
 * dish's name there by mistake: Haku maki (prints ナボ巻き, nabo maki) and Porco Pagot (prints 木霊, kodama).
 */
export const KANJI_PLATO: Record<string, string> = {
  dish_gyozas_nausicaa: '餃子',
  dish_rabas_fujimoto: '藤本のイカフライ',
  dish_alitas_howl: '手羽先',
  dish_calcifer_maki: 'カルシファー巻き',
  dish_boh_maki: 'ボー巻き',
  dish_nabo_maki: 'ナボ巻き',
  ramen_kodama: '木霊',
  ramen_mononoke: '物の怪',
  ramen_chihiro: '荻野千尋',
  ramen_kaonashi: 'カオナシ',
  dish_arroz_porco_rosso: '紅の豚',
  dish_totoro_bao: 'トトロバオ',
  dish_kimchi: '手作りキムチ',
  dish_mochis: '餅',
  drink_jarrita: '共有の一杯',
};

/** «para 1», «para 2» and «para 4» of the shared rituals. */
export const KANJI_PERSONAS: Record<number, string> = { 1: '一名様', 2: '二名様', 4: '四名様' };
export const KANJI_CALIENTES = 'ホットドリンク';

/** Hot drinks live in the mochis chapter, under their own heading. */
export const BEBIDAS_CALIENTES = ['drink_jarrita', 'retail_cafe_kaonashi'];

export const conOpciones = (d: MenuItem) => !!d.modifierGroups?.length;
export const tienePreciosDistintos = (d: MenuItem) => (d.modifiers || []).some((m) => m.priceMinor > 0);

const enLista = (nombres: string[], locale: Locale) => new Intl.ListFormat(locale, { type: 'disjunction' }).format(nombres);
const minus = (m: MenuModifier) => m.name.toLocaleLowerCase('es');

/** The choices that change the price, grouped by their final price: «cerdo o pollo» 30.900, «res» 32.900. */
export function variantes(d: MenuItem, locale: Locale): { nombre: string; precio: number }[] {
  const grupo = (d.modifiers || []).find((m) => m.priceMinor > 0)?.group;
  if (!grupo) return [];
  const porPrecio = new Map<number, string[]>();
  for (const m of (d.modifiers || []).filter((x) => x.group === grupo)) {
    const precio = d.price + m.priceMinor;
    porPrecio.set(precio, [...(porPrecio.get(precio) || []), minus(m)]);
  }
  return [...porPrecio].map(([precio, nombres]) => ({ nombre: enLista(nombres, locale), precio }));
}

/** «mango y maracuyá, kiwi y feijoa o mora y fresa»: the choices of a dish in one line. */
export const opcionesEnLinea = (d: MenuItem, locale: Locale) => enLista((d.modifiers || []).map(minus), locale);
