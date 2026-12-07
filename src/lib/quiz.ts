// "Eres lo que comes": three questions that end in real dishes from the 2026-I menu.
// The table was approved by the team on 2026-12-07; prices always come from the server's menu.

/**
 * The Japanese texts are written (messages/ja.json → quiz) but stay hidden until a native speaker
 * reviews them. While this is false the home section is not shown in Japanese, and the quiz page
 * falls back to English with a short note.
 */
export const QUIZ_JA_REVISADO = false;

export type Personas = 'uno' | 'dos' | 'cuatro';
export type Antojo = 'caldo' | 'fresco' | 'morder';
export type Dia = 'tranquilo' | 'fuerza' | 'nuevo';

export const PREGUNTAS = [
  { id: 'q1', opciones: ['uno', 'dos', 'cuatro'] },
  { id: 'q2', opciones: ['caldo', 'fresco', 'morder'] },
  { id: 'q3', opciones: ['tranquilo', 'fuerza', 'nuevo'] },
] as const;

/** One dish of a result: menu id, how many, and choices already made by the result (e.g. 16 wings). */
export interface PlatoResultado {
  id: string;
  qty: number;
  mods?: string[];
}

export interface Resultado {
  /** Key of the phrase in messages → quiz. */
  id: string;
  platos: PlatoResultado[];
  /** Rituals that already bring mochis: no extra mochi suggestion. */
  incluyeMochis?: boolean;
}

const p = (id: string, qty = 1, mods?: string[]): PlatoResultado => ({ id, qty, mods });

export const MOCHIS_ID = 'dish_mochis';

const TABLA: Record<`${Personas}-${Antojo}-${Dia}`, Resultado> = {
  // For one
  'uno-caldo-tranquilo': { id: 'r_kodama', platos: [p('ramen_kodama')] },
  'uno-caldo-fuerza': { id: 'r_kaonashi', platos: [p('ramen_kaonashi')] },
  'uno-caldo-nuevo': { id: 'r_pagot', platos: [p('ramen_porco_pagot')] },
  'uno-fresco-tranquilo': { id: 'r_nabo', platos: [p('dish_nabo_maki')] },
  'uno-fresco-fuerza': { id: 'r_haku', platos: [p('dish_haku_maki')] },
  'uno-fresco-nuevo': { id: 'r_calcifer', platos: [p('dish_calcifer_maki')] },
  'uno-morder-tranquilo': { id: 'r_totoro', platos: [p('dish_totoro_bao')] },
  'uno-morder-fuerza': { id: 'r_alitas', platos: [p('dish_alitas_howl', 1, ['portion_8'])] },
  'uno-morder-nuevo': { id: 'r_arroz', platos: [p('dish_arroz_porco_rosso')] },
  // For two
  'dos-caldo-tranquilo': { id: 'r_sushi_kodama', platos: [p('combo_sushi_kodama')] },
  'dos-caldo-fuerza': { id: 'r2_mononoke_kaonashi', platos: [p('ramen_mononoke'), p('ramen_kaonashi')] },
  'dos-caldo-nuevo': { id: 'r2_pagot_chihiro', platos: [p('ramen_porco_pagot'), p('ramen_chihiro')] },
  'dos-fresco-tranquilo': { id: 'r2_nabo_boh', platos: [p('dish_nabo_maki'), p('dish_boh_maki')] },
  'dos-fresco-fuerza': { id: 'r2_haku_nabo', platos: [p('dish_haku_maki'), p('dish_nabo_maki')] },
  'dos-fresco-nuevo': { id: 'r2_calcifer_haku', platos: [p('dish_calcifer_maki'), p('dish_haku_maki')] },
  'dos-morder-tranquilo': { id: 'r_totoro_alitas', platos: [p('combo_totoro_alitas')], incluyeMochis: true },
  'dos-morder-fuerza': { id: 'r_porco_alitas', platos: [p('combo_porco_alitas')] },
  'dos-morder-nuevo': { id: 'r2_arroz_totoro', platos: [p('dish_arroz_porco_rosso'), p('dish_totoro_bao')] },
  // For four
  'cuatro-caldo-tranquilo': { id: 'r_ritual_kodama', platos: [p('combo_ritual_kodama')], incluyeMochis: true },
  'cuatro-caldo-fuerza': { id: 'r4_mononoke_kaonashi', platos: [p('ramen_mononoke', 2), p('ramen_kaonashi', 2)] },
  'cuatro-caldo-nuevo': { id: 'r4_pagot_chihiro', platos: [p('ramen_porco_pagot', 2), p('ramen_chihiro', 2)] },
  'cuatro-fresco-tranquilo': { id: 'r4_nabo_boh', platos: [p('dish_nabo_maki', 2), p('dish_boh_maki', 2)] },
  'cuatro-fresco-fuerza': { id: 'r4_haku_nabo', platos: [p('dish_haku_maki', 2), p('dish_nabo_maki', 2)] },
  'cuatro-fresco-nuevo': {
    id: 'r4_makis',
    platos: [p('dish_calcifer_maki'), p('dish_boh_maki'), p('dish_nabo_maki'), p('dish_haku_maki')],
  },
  'cuatro-morder-tranquilo': { id: 'r_banquete', platos: [p('combo_banquete_porco')], incluyeMochis: true },
  'cuatro-morder-fuerza': {
    id: 'r4_alitas_fuerza',
    platos: [p('dish_alitas_howl', 1, ['portion_16']), p('dish_arroz_porco_rosso'), p('dish_rabas_fujimoto'), p('dish_totoro_bao', 2)],
  },
  'cuatro-morder-nuevo': {
    id: 'r4_totoro_arroz_gyozas',
    platos: [p('dish_totoro_bao', 2), p('dish_arroz_porco_rosso'), p('dish_gyozas_nausicaa')],
  },
};

export function resultadoDe(personas: Personas, antojo: Antojo, dia: Dia): Resultado {
  return TABLA[`${personas}-${antojo}-${dia}`];
}

/** Every result, for tests and for checking that each dish still exists on the menu. */
export const TODOS_LOS_RESULTADOS: Resultado[] = Object.values(TABLA);

/**
 * Japanese for the share image without a photo: only the category titles printed on the 2026-I menu
 * (no new translations). Categories without a printed title use the brand's own カオナシ.
 */
export const KANJI_CARTA: Partial<Record<string, string>> = {
  starters: '前菜',
  sharing: '共の儀',
  sushi: '寿司',
  ramen: '拉麺',
  specials: '特別',
  drinks: '飲み物',
};

export const kanjiDeCategoria = (categoria?: string) => (categoria && KANJI_CARTA[categoria]) || 'カオナシ';
