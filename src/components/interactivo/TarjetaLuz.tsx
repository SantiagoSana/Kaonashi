import React from 'react';
import { useMotionValue, useSpring } from 'motion/react';

/**
 * A card with a warm lantern light that follows the mouse.
 *
 * Adapted from "Spotlight Card", PrequelUI Animate (https://github.com/prequelui/prequelui-animate),
 * published on 21st.dev by infiniterraetincelle. Copyright (c) 2026 Vidhal. MIT License (full text
 * in docs/CREDITOS.md).
 * Kept: the pointer position smoothed by a spring. Changed: the spring is overdamped (no overshoot)
 * and slower; the glow is the Linterna amber at half strength, so text over it keeps its contrast;
 * the position is written to CSS variables instead of re-rendering; only motion's hooks are used
 * (no motion component), and it is off for touch, coarse pointers and reduced motion.
 */

// Overdamped spring (damping ratio > 1): the light drifts after the pointer and settles without bouncing.
const RESORTE = { stiffness: 110, damping: 28, mass: 0.9 };

const consulta = '(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)';

function useLuzDisponible() {
  const [ok, setOk] = React.useState(() => typeof window !== 'undefined' && window.matchMedia(consulta).matches);
  React.useEffect(() => {
    const mq = window.matchMedia(consulta);
    const cambio = () => setOk(mq.matches);
    mq.addEventListener('change', cambio);
    return () => mq.removeEventListener('change', cambio);
  }, []);
  return ok;
}

type Props = React.LiHTMLAttributes<HTMLLIElement> & {
  children: React.ReactNode;
  /** Stable id (the dish id): a card lights up once per visit, not again when the category changes. */
  encenderId?: string;
};

/**
 * A list item card. With a mouse, the light follows the pointer. On touch screens it lights up like a
 * lamp the first time it scrolls into view.
 */
export const TarjetaLuz: React.FC<Props> = ({ className = '', children, encenderId, ...props }) => {
  const disponible = useLuzDisponible();
  if (!disponible) {
    return (
      <TarjetaLampara className={className} encenderId={encenderId} {...props}>
        {children}
      </TarjetaLampara>
    );
  }
  return (
    <TarjetaConLuz className={className} {...props}>
      {children}
    </TarjetaConLuz>
  );
};

const TarjetaConLuz: React.FC<Props> = ({ className = '', children, onPointerMove, onPointerEnter, onPointerLeave, ...props }) => {
  const ref = React.useRef<HTMLLIElement>(null);
  const x = useMotionValue(0);
  const y = useMotionValue(0);
  const sx = useSpring(x, RESORTE);
  const sy = useSpring(y, RESORTE);
  const [activa, setActiva] = React.useState(false);

  // Write the smoothed position straight to CSS variables: no React render per frame.
  React.useEffect(() => {
    const quitarX = sx.on('change', (v) => ref.current?.style.setProperty('--luz-x', `${v}px`));
    const quitarY = sy.on('change', (v) => ref.current?.style.setProperty('--luz-y', `${v}px`));
    return () => {
      quitarX();
      quitarY();
    };
  }, [sx, sy]);

  const ubicar = (e: React.PointerEvent<HTMLLIElement>, saltar = false) => {
    const caja = ref.current?.getBoundingClientRect();
    if (!caja) return;
    const px = e.clientX - caja.left;
    const py = e.clientY - caja.top;
    if (saltar) {
      // On entering, start the light where the pointer is instead of sliding in from a corner.
      x.jump(px);
      y.jump(py);
      sx.jump(px);
      sy.jump(py);
    } else {
      x.set(px);
      y.set(py);
    }
  };

  return (
    <li
      ref={ref}
      className={`relative isolate overflow-hidden ${className}`}
      onPointerEnter={(e) => {
        onPointerEnter?.(e);
        if (e.pointerType !== 'mouse') return;
        ubicar(e, true);
        setActiva(true);
      }}
      onPointerMove={(e) => {
        onPointerMove?.(e);
        if (e.pointerType === 'mouse') ubicar(e);
      }}
      onPointerLeave={(e) => {
        onPointerLeave?.(e);
        setActiva(false);
      }}
      {...props}
    >
      {/* Behind the content (negative z inside the isolated card), never over prices or buttons. */}
      <span
        aria-hidden="true"
        data-activa={activa}
        className="luz-linterna pointer-events-none absolute inset-0 -z-10 rounded-[inherit] opacity-0 data-[activa=true]:opacity-100 transition-opacity duration-(--duracion-lenta) ease-(--ease-calma)"
      />
      {children}
    </li>
  );
};

// ------------------------------------------------------------------ Lamp that turns on (touch screens)
// Written by hand (no library): one shared IntersectionObserver, CSS animations of opacity and transform
// only (see .lampara in linterna.css). Each card animates once; with reduced motion nothing moves.

const encendidas = new Set<string>();
let observador: IntersectionObserver | null = null;
const alEntrar = new WeakMap<Element, () => void>();

function observar(el: Element, cb: () => void) {
  observador ??= new IntersectionObserver(
    (entradas) => {
      for (const e of entradas) {
        if (!e.isIntersecting) continue;
        observador!.unobserve(e.target);
        alEntrar.get(e.target)?.();
        alEntrar.delete(e.target);
      }
    },
    { threshold: 0.25, rootMargin: '0px 0px -6% 0px' }
  );
  alEntrar.set(el, cb);
  observador.observe(el);
  return () => {
    observador?.unobserve(el);
    alEntrar.delete(el);
  };
}

const puedeEncender = () =>
  typeof window !== 'undefined' && 'IntersectionObserver' in window && window.matchMedia('(prefers-reduced-motion: no-preference)').matches;

const TarjetaLampara: React.FC<Props> = ({ className = '', children, encenderId, ...props }) => {
  const ref = React.useRef<HTMLLIElement>(null);
  // apagada: waiting to be seen · encendida: the light rises, then the dish appears · quieta: done
  const [fase, setFase] = React.useState<'apagada' | 'encendida' | 'quieta'>(() =>
    !puedeEncender() || (encenderId && encendidas.has(encenderId)) ? 'quieta' : 'apagada'
  );

  React.useEffect(() => {
    if (fase !== 'apagada' || !ref.current) return;
    return observar(ref.current, () => {
      if (encenderId) encendidas.add(encenderId);
      setFase('encendida');
    });
  }, [fase, encenderId]);

  return (
    <li ref={ref} data-lampara={fase} className={`lampara relative isolate overflow-hidden ${className}`} {...props}>
      {fase !== 'quieta' && (
        <span
          aria-hidden="true"
          className="lampara-luz pointer-events-none absolute inset-0 -z-10 rounded-[inherit]"
          onAnimationEnd={() => setFase('quieta')}
        />
      )}
      {children}
    </li>
  );
};
