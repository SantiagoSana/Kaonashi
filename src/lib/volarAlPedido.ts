/**
 * "The dish flies to the order" (idea 4): a small amber light leaves the Add button, travels in a soft
 * arc to the order bar, and the bar glows once when it lands.
 *
 * Written by hand on the Web Animations API (built into the browser: 0 KB, no library). The idea comes
 * from Motion's "Add to basket" example, but no code was copied from it (docs/CREDITOS.md).
 * - The light is 14 px, ignores the pointer, and lives for under a second: it never hides a price or a button.
 * - The target is any element with data-destino-pedido (and position: relative, for the glow). If the bar is not on screen yet (first dish),
 *   it waits two frames for React to draw it; if there is still no target, nothing happens.
 * - With reduced motion nothing moves (the "Added" notice still tells the person).
 */
const EASE_CALMA = 'cubic-bezier(0.22, 0.61, 0.36, 1)';
// Overshoots upward first, then falls: together with a steady horizontal move, a thrown arc.
const EASE_ARCO = 'cubic-bezier(0.3, -0.55, 0.7, 1)';
const DURACION = 760;

const quieto = () => typeof window === 'undefined' || window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export function volarAlPedido(origen: Element | DOMRect | null | undefined) {
  if (!origen || quieto() || typeof document.body.animate !== 'function') return;
  const desde = origen instanceof DOMRect ? origen : origen.getBoundingClientRect();
  requestAnimationFrame(() => requestAnimationFrame(() => lanzar(desde)));
}

function lanzar(desde: DOMRect) {
  const destino = document.querySelector<HTMLElement>('[data-destino-pedido]');
  if (!destino) return;
  const icono = destino.querySelector<HTMLElement>('svg') ?? destino;
  const hasta = icono.getBoundingClientRect();
  if (!hasta.width && !hasta.height) return;

  const x0 = desde.left + desde.width / 2;
  const y0 = desde.top + desde.height / 2;
  const dx = hasta.left + hasta.width / 2 - x0;
  const dy = hasta.top + hasta.height / 2 - y0;

  // Outer element moves sideways at an even pace; the inner one moves up and down along the arc.
  const ejeX = document.createElement('span');
  const ejeY = document.createElement('span');
  ejeX.setAttribute('aria-hidden', 'true');
  ejeX.className = 'vuelo-pedido';
  ejeX.style.left = `${x0 - 7}px`;
  ejeX.style.top = `${y0 - 7}px`;
  ejeX.appendChild(ejeY);
  document.body.appendChild(ejeX);

  ejeX.animate([{ transform: 'translateX(0)' }, { transform: `translateX(${dx}px)` }], { duration: DURACION, easing: EASE_CALMA, fill: 'both' });
  const vuelo = ejeY.animate(
    [
      { transform: 'translateY(0) scale(1)', opacity: 0 },
      { transform: `translateY(${dy * 0.15}px) scale(1)`, opacity: 1, offset: 0.12 },
      { transform: `translateY(${dy}px) scale(0.55)`, opacity: 0.9 },
    ],
    { duration: DURACION, easing: EASE_ARCO, fill: 'both' }
  );

  const limpiar = () => ejeX.remove();
  vuelo.onfinish = () => {
    limpiar();
    // The bar takes the light: one slow glow, no bounce. The glow is its own layer and only its opacity
    // animates (compositor-friendly); the target must be position: relative.
    const brillo = document.createElement('span');
    brillo.setAttribute('aria-hidden', 'true');
    brillo.className = 'brillo-pedido';
    destino.appendChild(brillo);
    const luz = brillo.animate([{ opacity: 0 }, { opacity: 1, offset: 0.35 }, { opacity: 0 }], { duration: 900, easing: EASE_CALMA });
    luz.onfinish = luz.oncancel = () => brillo.remove();
  };
  vuelo.oncancel = limpiar;
}
