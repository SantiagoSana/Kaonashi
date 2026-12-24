import React from 'react';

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
