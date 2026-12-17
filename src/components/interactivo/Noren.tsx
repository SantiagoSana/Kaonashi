import React from 'react';

/**
 * Noren curtain on the first visit (idea 5). Written by hand, CSS only (see .noren in linterna.css).
 * Two cloth panels with the house name hang below the header, then part to the sides, as when you
 * walk into the restaurant. It shows once per device.
 * - It ignores the pointer from the first frame: taps go through it, nothing waits for it.
 * - It sits under the sticky header (z-20 < z-30), so the navigation buttons are never covered.
 * - With reduced motion, or if the browser keeps no storage, it is not shown at all.
 * - Only the house name, already printed on the menu (カオナシ): no characters, no drawings.
 */
const CLAVE = 'kns_noren_visto';

function primeraVisita(): boolean {
  try {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return false;
    return !localStorage.getItem(CLAVE);
  } catch {
    return false;
  }
}

export const Noren: React.FC = () => {
  const [visible, setVisible] = React.useState(primeraVisita);
  // Marked as seen in an effect (not while rendering), so React's double render in development
  // does not hide it before it is drawn.
  React.useEffect(() => {
    if (!visible) return;
    try {
      localStorage.setItem(CLAVE, '1');
    } catch {
      /* no storage: it simply shows again next time */
    }
  }, [visible]);
  if (!visible) return null;
  return (
    <div aria-hidden="true" className="noren">
      <span className="noren-tela noren-izq" lang="ja">
        カオ
      </span>
      <span className="noren-tela noren-der" lang="ja" onAnimationEnd={() => setVisible(false)}>
        ナシ
      </span>
    </div>
  );
};
