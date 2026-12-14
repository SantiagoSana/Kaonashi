import React from 'react';

/**
 * Calm titles (idea 6): a block fades in and rises 8 px the first time it scrolls into view.
 * A simple appearance, no blur (blur stutters on mid-range Android) and no letter splitting, so screen
 * readers read the title as one piece. Written by hand: one shared IntersectionObserver + a CSS transition
 * (see [data-aparece] in linterna.css). Use it for titles and kanji only, never around prices or buttons.
 *
 * Nothing is hidden until JavaScript has run and confirmed that motion is welcome, and a block already
 * on screen when the page opens is left as it is.
 */
let observador: IntersectionObserver | null = null;

function vigilar(el: HTMLElement) {
  observador ??= new IntersectionObserver(
    (entradas) => {
      for (const e of entradas) {
        if (!e.isIntersecting) continue;
        observador!.unobserve(e.target);
        e.target.setAttribute('data-aparece', 'si');
      }
    },
    // The huge top margin counts anything already above the screen as seen: someone who jumps straight
    // to the bottom (a link, the schedule QR) never finds an empty space when scrolling back up.
    { threshold: 0.2, rootMargin: '100000px 0px -8% 0px' }
  );
  observador.observe(el);
  return () => observador?.unobserve(el);
}

export const Aparece: React.FC<React.HTMLAttributes<HTMLDivElement>> = ({ children, ...props }) => {
  const ref = React.useRef<HTMLDivElement>(null);

  React.useLayoutEffect(() => {
    const el = ref.current;
    if (!el || !('IntersectionObserver' in window) || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    if (el.getBoundingClientRect().top < window.innerHeight) return;
    el.setAttribute('data-aparece', 'espera');
    return vigilar(el);
  }, []);

  return (
    <div ref={ref} {...props}>
      {children}
    </div>
  );
};
