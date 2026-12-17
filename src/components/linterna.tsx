import React from 'react';

/**
 * Linterna recipes (docs/DISENO.md §11) shared by the customer screens.
 * Only semantic tokens from styles/linterna.css: no loose colors or sizes.
 */

const transicion = 'motion-safe:transition-colors duration-(--duracion-rapida)';

/** The one amber fill of a screen. */
export const botonPrincipal = `inline-flex items-center justify-center gap-2 min-h-toque px-6 rounded-pildora border-2 border-acento-borde bg-acento text-sobre-acento text-precio font-bold foco-linterna hover:bg-acento-hover disabled:opacity-60 disabled:cursor-not-allowed ${transicion}`;
/** Every other action. */
export const botonSecundario = `inline-flex items-center justify-center gap-2 min-h-toque px-5 rounded-pildora border border-borde text-texto font-bold foco-linterna hover:bg-superficie-alta disabled:opacity-60 disabled:cursor-not-allowed ${transicion}`;
/** Icon-only round button (always pass aria-label). */
export const botonIcono = `inline-flex items-center justify-center min-h-toque min-w-toque rounded-pildora border border-borde text-texto foco-linterna hover:bg-superficie-alta disabled:opacity-60 ${transicion}`;
/** Text link inside a paragraph or list. */
export const enlace = 'font-bold underline underline-offset-4 foco-linterna rounded-campo hover:text-acento-texto';

/** Form field: input, select, textarea. */
export const campo = 'w-full min-h-toque bg-superficie-alta border border-borde rounded-campo px-4 py-2 text-cuerpo text-texto placeholder:text-texto/80 foco-linterna';
/** Visible label above a field. */
export const etiqueta = 'block text-nota font-bold mb-1';

/** Small bordered tag. */
export const chip = 'inline-flex items-center gap-1 text-nota font-bold border border-borde rounded-pildora px-3 py-0.5';
/** Card or sheet. */
export const hoja = 'bg-superficie rounded-hoja';
/** Price text. */
export const precio = 'text-precio font-bold text-acento-texto tabular-nums';

/** Option pill (radio/checkbox/aria-pressed): selected = 2px indicator edge, no amber fill. */
export const opcion = (on: boolean) =>
  `inline-flex items-center justify-center gap-1.5 min-h-toque px-4 rounded-pildora text-nota foco-linterna cursor-pointer has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-foco has-[:focus-visible]:outline-offset-2 ${
    on ? 'border-2 border-indicador bg-superficie-alta font-bold' : 'border border-borde hover:bg-superficie-alta'
  }`;

/** Decorative kanji over a title: large, on laca, so the soft tone keeps its contrast. */
export const Kanji: React.FC<{ children: string; className?: string }> = ({ children, className = '' }) => (
  <p className={`font-titulo font-semibold text-seccion text-texto-grande-suave tracking-[0.3em] ${className}`} lang="ja" aria-hidden="true">
    {children}
  </p>
);

/** Page header: kanji, title, optional line of text. */
export const EncabezadoPagina: React.FC<{ kanji?: string; titulo: string; children?: React.ReactNode; centrado?: boolean }> = ({
  kanji,
  titulo,
  children,
  centrado = false,
}) => (
  <header className={`space-y-2 ${centrado ? 'text-center' : ''}`}>
    {kanji && <Kanji>{kanji}</Kanji>}
    <h1 className="font-titulo font-semibold text-titulo lg:text-[3.5rem] text-balance">{titulo}</h1>
    {children && <div className={`max-w-[55ch] text-pretty ${centrado ? 'mx-auto' : ''}`}>{children}</div>}
  </header>
);

/** Inline error or confirmation message, announced to screen readers. */
export const Mensaje: React.FC<{ tipo: 'error' | 'exito'; children: React.ReactNode; className?: string }> = ({ tipo, children, className = '' }) => (
  <p role={tipo === 'error' ? 'alert' : 'status'} className={`font-bold ${tipo === 'error' ? 'text-error' : 'text-exito'} ${className}`}>
    {children}
  </p>
);

/**
 * Modal behaviour for sheets, drawers and dialogs: focus moves inside on open, Tab stays inside,
 * Escape closes, the page behind does not scroll, and focus returns to the opener on close.
 */
export function useDialogo(abierto: boolean, contenedor: React.RefObject<HTMLElement | null>, onCerrar: () => void) {
  const cerrarRef = React.useRef(onCerrar);
  cerrarRef.current = onCerrar;
  React.useEffect(() => {
    if (!abierto) return;
    const previo = document.activeElement as HTMLElement | null;
    const enfocables = () =>
      Array.from(
        contenedor.current?.querySelectorAll<HTMLElement>('button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])') || []
      );
    const marco = requestAnimationFrame(() => (contenedor.current?.querySelector<HTMLElement>('[data-autofoco]') || enfocables()[0])?.focus());
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        cerrarRef.current();
        return;
      }
      if (e.key !== 'Tab') return;
      const lista = enfocables();
      if (!lista.length) return;
      const primero = lista[0];
      const ultimo = lista[lista.length - 1];
      if (e.shiftKey && document.activeElement === primero) {
        e.preventDefault();
        ultimo.focus();
      } else if (!e.shiftKey && document.activeElement === ultimo) {
        e.preventDefault();
        primero.focus();
      }
    };
    document.addEventListener('keydown', onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      cancelAnimationFrame(marco);
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = overflow;
      if (previo && document.contains(previo)) requestAnimationFrame(() => previo.focus());
    };
  }, [abierto, contenedor]);
}
