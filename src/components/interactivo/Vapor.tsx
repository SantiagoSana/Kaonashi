import React from 'react';

/**
 * Steam rising from a bowl (idea 3). CSS only (see .vapor in linterna.css): three soft wisps that
 * animate opacity and transform. Written by hand, no third-party code.
 * - Lives inside the photo frame (overflow hidden): it never covers a name, a price or a button.
 * - Runs only while the photo is on screen; with reduced motion it is not drawn at all.
 */
export const Vapor: React.FC = () => {
  const ref = React.useRef<HTMLSpanElement>(null);

  React.useEffect(() => {
    const el = ref.current;
    if (!el || !('IntersectionObserver' in window)) return;
    const io = new IntersectionObserver(([e]) => el.setAttribute('data-visible', String(e.isIntersecting)), { threshold: 0.1 });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  return (
    <span ref={ref} aria-hidden="true" data-visible="false" className="vapor">
      <span />
      <span />
      <span />
    </span>
  );
};
