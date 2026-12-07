import React from 'react';
import { Check, Plus, X } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { Price } from '../Price';
import { MenuItem, Locale } from '../../lib/types';
import { resolveModifiers } from '../../lib/modifiers';
import { botonIcono, botonPrincipal, hoja, useDialogo } from '../linterna';

export interface EntradaHoja {
  dish: MenuItem;
  qty: number;
  /** Choices preset by the result (e.g. 16 wings); the guest can still change them. */
  mods?: string[];
}

const nombre = (d: MenuItem, l: Locale) => d.names[l] || d.names.es;

/** Dish without sold-out options. */
const disponible = (d: MenuItem): MenuItem => ({ ...d, modifiers: (d.modifiers || []).filter((m) => !d.soldOutModifiers?.includes(m.id)) });

/** Same rules as the dish sheet: one per group when max is 1, never below min, at most max. */
function alternar(dish: MenuItem, elegidas: string[], modId: string): string[] {
  const mod = dish.modifiers?.find((m) => m.id === modId);
  const grupo = dish.modifierGroups?.find((g) => g.id === mod?.group);
  if (!mod || !grupo || dish.soldOutModifiers?.includes(modId)) return elegidas;
  const enGrupo = elegidas.filter((id) => dish.modifiers?.find((m) => m.id === id)?.group === grupo.id);
  if (elegidas.includes(modId)) return enGrupo.length > grupo.min ? elegidas.filter((id) => id !== modId) : elegidas;
  if (grupo.max === 1) return [...elegidas.filter((id) => !enGrupo.includes(id)), modId];
  if (enGrupo.length >= grupo.max) return [...elegidas.filter((id) => id !== enGrupo[0]), modId];
  return [...elegidas, modId];
}

/**
 * One sheet for a result with several dishes: a section per dish (per unit, so two ramen can have
 * different heat), dishes without options listed as they are, and a single "Add everything · total".
 */
export const HojaCombinada: React.FC<{
  entradas: EntradaHoja[];
  textos: (k: string, v?: Record<string, string | number>) => string;
  onCerrar: () => void;
  onAgregado: () => void;
}> = ({ entradas, textos, onCerrar, onAgregado }) => {
  const { t, locale, addToCart } = useApp();
  const panel = React.useRef<HTMLDivElement>(null);
  useDialogo(true, panel, onCerrar);

  // One "unit" per plate that needs choices; the rest go in as they are.
  const unidades = React.useMemo(
    () =>
      entradas
        .filter((e) => e.dish.available && e.dish.modifierGroups?.length)
        .flatMap((e) => Array.from({ length: e.qty }, (_, i) => ({ key: `${e.dish.id}#${i}`, dish: disponible(e.dish), n: i + 1, total: e.qty, mods: e.mods || [] }))),
    [entradas]
  );
  const sinOpciones = entradas.filter((e) => e.dish.available && !e.dish.modifierGroups?.length);
  const agotados = entradas.filter((e) => !e.dish.available);

  const [elegidas, setElegidas] = React.useState<Record<string, string[]>>(() =>
    Object.fromEntries(unidades.map((u) => [u.key, resolveModifiers(u.dish, u.mods).map((m) => m.id)]))
  );

  const total =
    unidades.reduce((s, u) => s + u.dish.price + resolveModifiers(u.dish, elegidas[u.key] || []).reduce((a, m) => a + m.priceMinor, 0), 0) +
    sinOpciones.reduce((s, e) => s + e.dish.price * e.qty, 0);

  const agregarTodo = () => {
    for (const u of unidades) addToCart(u.dish, 1, resolveModifiers(u.dish, elegidas[u.key] || []));
    for (const e of sinOpciones) addToCart(e.dish, e.qty);
    onAgregado();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-6 bg-fondo/80 backdrop-blur-sm" onClick={onCerrar}>
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby="hoja-combinada-titulo"
        onClick={(e) => e.stopPropagation()}
        className={`${hoja} rounded-b-none sm:rounded-hoja shadow-hoja w-full sm:max-w-lg max-h-[92dvh] flex flex-col overscroll-contain`}
      >
        <div className="overflow-y-auto overscroll-contain p-5 sm:p-6 space-y-6">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0 space-y-1">
              <h2 id="hoja-combinada-titulo" className="font-titulo font-semibold text-seccion text-balance">
                {textos('hojaTitulo')}
              </h2>
              <p>{textos('hojaIntro')}</p>
            </div>
            <button type="button" onClick={onCerrar} aria-label={textos('cerrar')} className={`${botonIcono} shrink-0`}>
              <X size={20} aria-hidden="true" />
            </button>
          </div>

          {unidades.map((u) => (
            <section key={u.key} aria-labelledby={`hoja-${u.key}`} className="space-y-3 pt-4 border-t border-divisor first-of-type:border-t-0 first-of-type:pt-0">
              <h3 id={`hoja-${u.key}`} className="font-titulo font-semibold text-plato">
                {nombre(u.dish, locale)}
                {u.total > 1 && <span className="font-texto text-nota font-bold"> · {textos('unidad', { n: u.n, total: u.total })}</span>}
              </h3>
              {(u.dish.modifierGroups || []).map((g) => {
                const opts = (u.dish.modifiers || []).filter((m) => m.group === g.id);
                const tipo = g.max === 1 ? 'radio' : 'checkbox';
                return (
                  <fieldset key={g.id}>
                    <legend className="font-bold mb-2">
                      {g.label[locale] || g.label.es}{' '}
                      <span className="text-nota font-medium">· {g.max > 1 ? t('menu.upTo', { n: g.max }) : t('menu.required')}</span>
                    </legend>
                    <div className="flex flex-wrap gap-2">
                      {opts.map((o) => {
                        const on = (elegidas[u.key] || []).includes(o.id);
                        return (
                          <label
                            key={o.id}
                            className={`inline-flex items-center gap-1.5 min-h-toque px-4 rounded-pildora text-nota cursor-pointer has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-foco has-[:focus-visible]:outline-offset-2 ${
                              on ? 'border-2 border-indicador bg-superficie-alta font-bold' : 'border border-borde hover:bg-superficie-alta'
                            }`}
                          >
                            <input
                              type={tipo}
                              name={`hoja-${u.key}-${g.id}`}
                              value={o.id}
                              checked={on}
                              onChange={() => setElegidas((prev) => ({ ...prev, [u.key]: alternar(u.dish, prev[u.key] || [], o.id) }))}
                              className="sr-only"
                            />
                            {on && <Check size={16} aria-hidden="true" />}
                            {o.name}
                            {o.priceMinor > 0 && (
                              <span className="text-acento-texto font-bold">
                                {' '}
                                +<Price linterna amountMinor={o.priceMinor} />
                              </span>
                            )}
                          </label>
                        );
                      })}
                    </div>
                  </fieldset>
                );
              })}
            </section>
          ))}

          {sinOpciones.length > 0 && (
            <section aria-labelledby="hoja-tal-cual" className="pt-4 border-t border-divisor space-y-2">
              <h3 id="hoja-tal-cual" className="font-bold">
                {textos('talCual')}
              </h3>
              <ul className="space-y-1">
                {sinOpciones.map((e) => (
                  <li key={e.dish.id}>
                    {e.qty > 1 && <span className="tabular-nums">{e.qty} × </span>}
                    {nombre(e.dish, locale)}
                  </li>
                ))}
              </ul>
            </section>
          )}

          {agotados.map((e) => (
            <p key={e.dish.id} className="text-nota font-bold">
              {nombre(e.dish, locale)}: {textos('agotado')}
            </p>
          ))}
        </div>

        {/* The one amber fill of the sheet */}
        <div className="border-t border-divisor p-4 sm:px-6 pb-[max(1rem,env(safe-area-inset-bottom))]">
          <button type="button" onClick={agregarTodo} className={`${botonPrincipal} w-full justify-between`}>
            <span className="inline-flex items-center gap-2">
              <Plus size={20} aria-hidden="true" /> {textos('agregarTodo')}
            </span>
            <Price linterna amountMinor={total} />
          </button>
        </div>
      </div>
    </div>
  );
};
