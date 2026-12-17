import React from 'react';
import { MenuItem, fondoFotoDe } from '../lib/types';
import { useApp } from '../context/AppContext';
import { Vapor } from './interactivo/Vapor';

/**
 * Dish photo for Linterna screens (docs/DISENO.md §8).
 * - fondoFoto 'claro' (every photo today): warm frame, never blended or cropped round.
 * - fondoFoto 'oscuro': unframed "moon" with the lantern glow behind it.
 * - No photo yet: a quiet sheet with the dish's Japanese name. Nothing is drawn or generated.
 */
export const FotoPlato: React.FC<{
  dish: MenuItem;
  /** 'ficha' = 4:3 hero photo, 'miniatura' = 1:1 thumbnail. */
  forma?: 'ficha' | 'miniatura';
  /** Lazy-load unless the photo is above the fold. */
  prioridad?: boolean;
  className?: string;
}> = ({ dish, forma = 'ficha', prioridad = false, className = '' }) => {
  const { locale } = useApp();
  const proporcion = forma === 'ficha' ? 'aspect-[4/3]' : 'aspect-square';
  const nombre = dish.names[locale] || dish.names.es;

  if (!dish.imageUrl) {
    const kanji = (dish.names.ja || '').replace(/\s*\(.*\)$/, '').split(/[\s・]/)[0].slice(0, 4);
    return (
      <div
        className={`${proporcion} rounded-foto bg-superficie-alta shadow-marco flex items-center justify-center ${className}`}
        aria-hidden="true"
      >
        <span className={`font-titulo font-semibold text-texto [writing-mode:vertical-rl] tracking-widest ${forma === 'ficha' ? 'text-seccion' : 'text-precio'}`}>
          {kanji}
        </span>
      </div>
    );
  }

  const luna = fondoFotoDe(dish) === 'oscuro';
  return (
    <div className={`relative ${proporcion} ${luna ? 'foto-luna' : 'foto-marco'} ${className}`}>
      {dish.category === 'ramen' && <Vapor />}
      <img
        src={dish.imageUrl}
        alt={nombre}
        loading={prioridad ? 'eager' : 'lazy'}
        decoding="async"
        width={forma === 'ficha' ? 800 : 400}
        height={forma === 'ficha' ? 600 : 400}
      />
    </div>
  );
};
