import React from 'react';
import { MenuItem } from '../lib/types';

// Dish image. Real photos go in MenuItem.imageUrl (e.g. /images/menu/ramen-kodama.webp);
// until then, a lacquered bowl under lantern light with the dish's Japanese name.
export const DishArt: React.FC<{ dish: MenuItem; size?: 'sm' | 'md' | 'lg'; className?: string }> = ({ dish, size = 'md', className = '' }) => {
  const h = dish.art?.hue ?? 30;
  const box = size === 'lg' ? 'h-48' : size === 'sm' ? 'h-28' : 'h-40';
  const bowl = size === 'lg' ? 'w-28 h-28 text-2xl' : size === 'sm' ? 'w-16 h-16 text-sm' : 'w-24 h-24 text-lg';
  const steaming = dish.category === 'ramen' || dish.id === 'drink_jarrita';
  const label = (dish.names.ja || '').replace(/\s*\(.*\)$/, '').slice(0, 4);

  if (dish.imageUrl) {
    return (
      <div className={`${box} rounded-xl overflow-hidden relative ${className}`}>
        <img src={dish.imageUrl} alt={dish.names.es} loading="lazy" className="w-full h-full object-cover" />
        <div className="absolute inset-0 bg-gradient-to-t from-black/40 to-transparent" />
      </div>
    );
  }

  return (
    <div
      className={`${box} rounded-xl relative overflow-hidden flex items-center justify-center bg-koshi ${className}`}
      style={{ background: `radial-gradient(ellipse at 50% 30%, hsl(${h} 45% 18% / 0.9), rgb(var(--background)) 75%)` }}
      aria-hidden="true"
    >
      <div className="absolute inset-0 bg-koshi opacity-60" />
      {steaming && (
        <div className="absolute top-3 left-1/2 -translate-x-1/2 flex gap-2 opacity-70">
          {[0, 1, 2].map((i) => (
            <span key={i} className="block w-1 h-6 rounded-full bg-[rgb(var(--text))]/30 blur-[2px] animate-steam" style={{ animationDelay: `${i * 1.2}s` }} />
          ))}
        </div>
      )}
      <div
        className={`${bowl} rounded-full flex items-center justify-center font-display font-bold text-[rgb(var(--text))]/70 relative`}
        style={{
          background: `radial-gradient(circle at 50% 35%, hsl(${h} 55% 30%), hsl(${h} 60% 9%) 72%)`,
          boxShadow: `0 0 0 1px rgb(var(--primary) / 0.18), 0 14px 30px -10px hsl(${h} 70% 30% / 0.6), inset 0 -6px 14px rgb(0 0 0 / 0.45)`,
        }}
      >
        <span className="tracking-widest [writing-mode:vertical-rl] leading-none">{label}</span>
      </div>
    </div>
  );
};
