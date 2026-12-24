import React from 'react';
import { recorteDe, srcSet } from '../../lib/imagenesCarta';
import { KANJI_CARTA } from '../../lib/quiz';
import type { MenuItem } from '../../lib/types';

/**
 * Carta viva recipes (DESIGN.md). Only tokens from styles/carta-viva.css.
 * Press: scale 0.97 in 160ms with a strong ease-out. Hover only where there is a real pointer.
 * With reduced motion the press scale goes away; colour changes stay.
 */

const presion =
  'touch-manipulation motion-safe:transition-[transform,background-color,color] motion-safe:duration-160 motion-safe:ease-(--ease-toque) motion-safe:active:scale-[0.97] disabled:active:scale-100';

/** Main action on a light ground: ink pill. One per screen. */
export const botonTinta = `inline-flex items-center justify-center gap-2 min-h-boton px-7 rounded-full bg-tinta text-papel font-carta font-semibold foco-carta ${presion} [@media(hover:hover)]:hover:bg-tinta-suave disabled:opacity-50 disabled:cursor-not-allowed`;
/** Main action on ink or violet: paper pill. */
export const botonPapel = `inline-flex items-center justify-center gap-2 min-h-boton px-7 rounded-full bg-papel text-tinta font-carta font-semibold foco-carta ${presion} [@media(hover:hover)]:hover:bg-niebla disabled:opacity-50 disabled:cursor-not-allowed`;
/** Second action: outlined pill that takes the colour of its ground. */
export const botonBorde = `inline-flex items-center justify-center gap-2 min-h-boton px-6 rounded-full border border-current font-carta font-semibold foco-carta ${presion} [@media(hover:hover)]:hover:bg-tinta/5 disabled:opacity-50 disabled:cursor-not-allowed`;
/** Round icon button (always pass aria-label). */
export const botonIconoCV = `inline-flex items-center justify-center size-12 rounded-full border border-trazo text-tinta foco-carta ${presion} [@media(hover:hover)]:hover:bg-madera-clara`;
/** Text link. */
export const enlaceCV = 'font-semibold underline underline-offset-4 decoration-1 foco-carta rounded-sm [@media(hover:hover)]:hover:decoration-2';
/** Small pill tag. */
export const etiquetaCV = 'inline-flex items-center min-h-8 px-3 rounded-full border border-trazo text-etiqueta font-semibold';
/** Capital-letter line in Josefin (brand, short phrases). Text must be 14px+ to read. */
export const rotulo = 'font-marca font-light uppercase tracking-(--tracking-rotulo) text-etiqueta';

/** Colour of a menu chapter (kanji and large words only). */
export const COLOR_CAPITULO: Record<string, string> = {
  starters: 'text-cap-entradas',
  sharing: 'text-cap-rituales',
  sushi: 'text-cap-sushi',
  ramen: 'text-cap-ramen',
  specials: 'text-cap-especiales',
  desserts: 'text-cap-mochis',
  drinks: 'text-cap-bebidas',
};

/** Chapter kanji for each category: the titles printed on the 2026-I menu (mochis: 餅). */
export const kanjiCapitulo = (categoria: string) => KANJI_CARTA[categoria] || (categoria === 'desserts' ? '餅' : 'カオナシ');

/**
 * A dish as the menu shows it: its cut-out on light wood, or, while it has none, its chapter kanji
 * set large in the chapter colour. Never a drawing and never a generated picture.
 */
export const PlatoRecortado: React.FC<{
  dish: Pick<MenuItem, 'id' | 'category' | 'names'>;
  /** Width the picture takes on screen, for the browser to pick the file ("(min-width: 64rem) 420px, 80vw"). */
  sizes: string;
  /** Above the fold: load at once. */
  prioridad?: boolean;
  alt: string;
  className?: string;
}> = ({ dish, sizes, prioridad = false, alt, className = '' }) => {
  const r = recorteDe(dish.id);
  if (!r) {
    return (
      <div className={`flex items-center justify-center ${className}`} aria-hidden="true">
        <span lang="ja" className={`font-kanji font-bold text-[clamp(4rem,14vw,7rem)] leading-none ${COLOR_CAPITULO[dish.category] || 'text-tinta'}`}>
          {kanjiCapitulo(dish.category)}
        </span>
      </div>
    );
  }
  return (
    <img
      src={r.src}
      srcSet={srcSet(r)}
      sizes={sizes}
      width={r.w}
      height={r.h}
      alt={alt}
      loading={prioridad ? 'eager' : 'lazy'}
      decoding="async"
      className={`h-auto object-contain ${className}`}
    />
  );
};
