// Carta viva images: optimised WebP in two widths (public/images/carta), made from docs/referencias/carta-viva/imagenes.
// Cut-outs keep their transparency and sit on light wood. Keyed in code by dish id, so no database change is needed.

export interface Imagen {
  /** Large file (its natural width). */
  src: string;
  /** 360px-wide file for cards and phones. */
  srcPeq: string;
  w: number;
  h: number;
  wPeq: number;
}

export const RECORTES = {
  'alitas': { src: '/images/carta/alitas-525.webp', srcPeq: '/images/carta/alitas-360.webp', w: 525, h: 523, wPeq: 360 },
  'arroz': { src: '/images/carta/arroz-636.webp', srcPeq: '/images/carta/arroz-360.webp', w: 636, h: 628, wPeq: 360 },
  'bao': { src: '/images/carta/bao-625.webp', srcPeq: '/images/carta/bao-360.webp', w: 625, h: 312, wPeq: 360 },
  'bebidas': { src: '/images/carta/bebidas-720.webp', srcPeq: '/images/carta/bebidas-360.webp', w: 720, h: 304, wPeq: 360 },
  'gyozas': { src: '/images/carta/gyozas-720.webp', srcPeq: '/images/carta/gyozas-360.webp', w: 720, h: 242, wPeq: 360 },
  'kodama': { src: '/images/carta/kodama-578.webp', srcPeq: '/images/carta/kodama-360.webp', w: 578, h: 537, wPeq: 360 },
  'maki': { src: '/images/carta/maki-720.webp', srcPeq: '/images/carta/maki-360.webp', w: 720, h: 258, wPeq: 360 },
  'mochis': { src: '/images/carta/mochis-511.webp', srcPeq: '/images/carta/mochis-360.webp', w: 511, h: 521, wPeq: 360 },
  'porco-pagot': { src: '/images/carta/porco-pagot-477.webp', srcPeq: '/images/carta/porco-pagot-360.webp', w: 477, h: 412, wPeq: 360 },
  'ramen-kaonashi': { src: '/images/carta/ramen-kaonashi-574.webp', srcPeq: '/images/carta/ramen-kaonashi-360.webp', w: 574, h: 550, wPeq: 360 },
} satisfies Record<string, Imagen>;

export const FOTOS = {
  fideos: { src: '/images/carta/fideos-933.webp', srcPeq: '/images/carta/fideos-640.webp', w: 933, h: 1400, wPeq: 640 },
  fachada: { src: '/images/carta/fachada-880.webp', srcPeq: '/images/carta/fachada-480.webp', w: 880, h: 663, wPeq: 480 },
  madera: { src: '/images/carta/madera-1400.webp', srcPeq: '/images/carta/madera-700.webp', w: 1400, h: 934, wPeq: 700 },
} satisfies Record<string, Imagen>;

/** Ensō, the brush circle of the Ensō system (DESIGN.md): ink for washi grounds, bone for dark ones. The washi texture is a CSS background. */
export const ENSO = {
  tinta: { src: '/images/carta/enso-tinta-1100.webp', srcPeq: '/images/carta/enso-tinta-600.webp', w: 1100, h: 1100, wPeq: 600 },
  hueso: { src: '/images/carta/enso-hueso-1100.webp', srcPeq: '/images/carta/enso-hueso-600.webp', w: 1100, h: 1100, wPeq: 600 },
} satisfies Record<string, Imagen>;

/** Cut-out per dish id. Dishes without their own cut-out yet return undefined (the screen shows the chapter kanji instead). */
const POR_PLATO: Record<string, keyof typeof RECORTES> = {
  dish_gyozas_nausicaa: 'gyozas',
  dish_alitas_howl: 'alitas',
  dish_calcifer_maki: 'maki',
  ramen_kodama: 'kodama',
  ramen_kaonashi: 'ramen-kaonashi',
  ramen_porco_pagot: 'porco-pagot',
  dish_arroz_porco_rosso: 'arroz',
  dish_totoro_bao: 'bao',
  dish_mochis: 'mochis',
  drink_soda_arrietty: 'bebidas',
};

export const recorteDe = (dishId: string): Imagen | undefined => (POR_PLATO[dishId] ? RECORTES[POR_PLATO[dishId]] : undefined);

/** srcset for an image: the small file and the large one by width. */
export const srcSet = (i: Imagen) => (i.wPeq === i.w ? i.src : `${i.srcPeq} ${i.wPeq}w, ${i.src} ${i.w}w`);
