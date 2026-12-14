import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useApp } from '../context/AppContext';
import { Price } from '../components/Price';
import { TarjetaLuz } from '../components/interactivo/TarjetaLuz';
import { FotoPlato } from '../components/FotoPlato';
import { CocinaDescansa } from '../components/CocinaDescansa';
import { useCocina, useSitio } from '../components/SitioCliente';
import { MenuItem, Locale } from '../lib/types';
import { resolveModifiers, SelectedModifier } from '../lib/modifiers';
import { volarAlPedido } from '../lib/volarAlPedido';
import { Search, Flame, AlertTriangle, X, Plus, Film, ShoppingBag, ExternalLink, SlidersHorizontal, Check } from 'lucide-react';

const CATEGORIES = ['sharing', 'ramen', 'sushi', 'starters', 'specials', 'desserts', 'drinks'] as const;
type Categoria = 'all' | (typeof CATEGORIES)[number];

const nameOf = (d: MenuItem, locale: Locale) => d.names[locale] || d.names.es;
const descOf = (d: MenuItem, locale: Locale) => d.descriptions[locale] || d.descriptions.es;
const jaOf = (d: MenuItem) => (d.names.ja || '').replace(/\s*\(.*\)$/, '');

const botonPrincipal =
  'inline-flex items-center justify-center gap-2 min-h-toque px-6 rounded-pildora border-2 border-acento-borde bg-acento text-sobre-acento text-precio font-bold foco-linterna hover:bg-acento-hover motion-safe:transition-colors duration-(--duracion-rapida)';
const botonSecundario =
  'inline-flex items-center justify-center gap-2 min-h-toque px-5 rounded-pildora border border-borde text-texto font-bold foco-linterna hover:bg-superficie-alta motion-safe:transition-colors duration-(--duracion-rapida)';
const chip = 'inline-flex items-center gap-1 text-nota font-bold border border-borde rounded-pildora px-3 py-0.5';

/** Category from the URL (?cat=ramen), so a QR or a shared link can open one section. */
const categoriaDeUrl = (): Categoria => {
  const c = new URLSearchParams(window.location.search).get('cat');
  return c && (CATEGORIES as readonly string[]).includes(c) ? (c as Categoria) : 'all';
};

export const Menu: React.FC = () => {
  const { t, locale, addToCart, activeCoupon, cartTotalCount, pricing, activeBranch } = useApp();
  const status = useCocina();
  const { abrirPedido, setBarraPedido } = useSitio();
  const cerrada = status?.kitchenOpen === false;

  const [dishes, setDishes] = useState<MenuItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedCategory, setSelectedCategory] = useState<Categoria>(categoriaDeUrl);
  const [searchQuery, setSearchQuery] = useState('');
  const [excludedAllergens, setExcludedAllergens] = useState<string[]>([]);
  const [sortBy, setSortBy] = useState<'menu' | 'price_asc' | 'price_desc'>('menu');
  const [selectedDish, setSelectedDish] = useState<MenuItem | null>(null);
  const [choices, setChoices] = useState<string[]>([]);
  const [allergenWarning, setAllergenWarning] = useState<{ dish: MenuItem; mods: SelectedModifier[] } | null>(null);
  const [aviso, setAviso] = useState('');
  const avisoTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const disparador = useRef<HTMLElement | null>(null);
  const cerrarRef = useRef<HTMLButtonElement>(null);
  const confirmarRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    fetch('/api/menu')
      .then((r) => r.json())
      // A dish whose ingredients ran out today shows as sold out, like one the kitchen switched off.
      .then((d) => setDishes((d.items || []).map((m: MenuItem) => (m.soldOutToday ? { ...m, available: false } : m))))
      .catch(() => {})
      .finally(() => setLoading(false));

    fetch('/api/track', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ eventId: crypto.randomUUID(), type: 'menu_view', path: '/menu', campaignId: activeCoupon?.campaignId }),
    }).catch(() => {});
  }, [activeCoupon]);

  // The bottom bar shows while there is an order, or the "kitchen resting" notice when closed.
  const hayBarra = cerrada || cartTotalCount > 0;
  useEffect(() => {
    setBarraPedido(hayBarra);
    return () => setBarraPedido(false);
  }, [hayBarra, setBarraPedido]);

  useEffect(() => () => clearTimeout(avisoTimer.current), []);

  const elegirCategoria = (id: Categoria) => {
    setSelectedCategory(id);
    const url = new URL(window.location.href);
    if (id === 'all') url.searchParams.delete('cat');
    else url.searchParams.set('cat', id);
    window.history.replaceState(window.history.state, '', url);
  };

  const allergenList = useMemo(() => [...new Set(dishes.flatMap((d) => d.allergens))].sort(), [dishes]);

  const filtered = dishes.filter((dish) => {
    if (selectedCategory !== 'all' && dish.category !== selectedCategory) return false;
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      const hay = [dish.names.es, dish.names.en, dish.names.ja, dish.names.romaji, dish.descriptions.es, dish.descriptions.en, dish.ghibli?.es, dish.ghibli?.en, ...dish.ingredients]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      if (!hay.includes(q)) return false;
    }
    if (excludedAllergens.some((a) => dish.allergens.includes(a))) return false;
    return true;
  });
  if (sortBy !== 'menu') filtered.sort((a, b) => (sortBy === 'price_asc' ? a.price - b.price : b.price - a.price));

  const groups =
    selectedCategory === 'all' && sortBy === 'menu'
      ? CATEGORIES.map((c) => ({ id: c as Categoria, items: filtered.filter((d) => d.category === c) })).filter((g) => g.items.length)
      : [{ id: selectedCategory, items: filtered }];

  const filtrosActivos = excludedAllergens.length + (sortBy !== 'menu' ? 1 : 0);

  const avisar = (msg: string) => {
    setAviso(msg);
    clearTimeout(avisoTimer.current);
    avisoTimer.current = setTimeout(() => setAviso(''), 2500);
  };

  const openDish = (dish: MenuItem, origen: HTMLElement | null) => {
    disparador.current = origen;
    setSelectedDish(dish);
    const out = dish.soldOutModifiers || [];
    setChoices(resolveModifiers({ ...dish, modifiers: (dish.modifiers || []).filter((m) => !out.includes(m.id)) }, []).map((m) => m.id));
  };

  // ?plato=<id> (from the quiz or a shared link) opens that dish's sheet once the menu is here.
  const platoDeUrl = useRef(new URLSearchParams(window.location.search).get('plato'));
  useEffect(() => {
    const id = platoDeUrl.current;
    if (!id || !dishes.length) return;
    platoDeUrl.current = null;
    const dish = dishes.find((d) => d.id === id);
    if (dish) openDish(dish, null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dishes]);

  const closeDish = () => {
    setSelectedDish(null);
    // Focus goes back to whatever opened the sheet.
    requestAnimationFrame(() => disparador.current?.focus());
  };

  // Dialogs: focus inside on open, Escape closes, the page behind does not scroll.
  useEffect(() => {
    if (!selectedDish && !allergenWarning) return;
    (allergenWarning ? confirmarRef : cerrarRef).current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (allergenWarning) setAllergenWarning(null);
        else closeDish();
        return;
      }
      // Keep Tab inside the open dialog.
      if (e.key !== 'Tab') return;
      const dialogo = document.querySelector<HTMLElement>(allergenWarning ? '[role="alertdialog"]' : '[role="dialog"]');
      const focos = dialogo?.querySelectorAll<HTMLElement>('button:not([disabled]), input:not([disabled]), a[href], select, textarea');
      if (!focos?.length) return;
      const primero = focos[0];
      const ultimo = focos[focos.length - 1];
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
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = overflow;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedDish, allergenWarning]);

  const toggleChoice = (dish: MenuItem, modId: string) => {
    const mod = dish.modifiers?.find((m) => m.id === modId);
    const group = dish.modifierGroups?.find((g) => g.id === mod?.group);
    if (!mod || !group || dish.soldOutModifiers?.includes(modId)) return;
    setChoices((prev) => {
      const inGroup = prev.filter((id) => dish.modifiers?.find((m) => m.id === id)?.group === group.id);
      if (prev.includes(modId)) {
        return inGroup.length > group.min ? prev.filter((id) => id !== modId) : prev;
      }
      if (group.max === 1) return [...prev.filter((id) => !inGroup.includes(id)), modId];
      if (inGroup.length >= group.max) return [...prev.filter((id) => id !== inGroup[0]), modId];
      return [...prev, modId];
    });
  };

  const agregar = (dish: MenuItem, mods: SelectedModifier[], origen?: Element | DOMRect | null) => {
    addToCart(dish, 1, mods);
    avisar(t('menu.added'));
    volarAlPedido(origen);
  };

  /** Returns true when the dish went into the order (false if it waits for the allergen check). */
  const commitAdd = (dish: MenuItem, mods: SelectedModifier[], origen?: Element | DOMRect | null) => {
    if (excludedAllergens.some((a) => dish.allergens.includes(a))) {
      setAllergenWarning({ dish, mods });
      return false;
    }
    agregar(dish, mods, origen);
    return true;
  };

  const quickAdd = (dish: MenuItem, origen: HTMLElement) => {
    if (dish.modifierGroups?.length) return openDish(dish, origen);
    commitAdd(dish, [], origen);
  };

  const selectedMods = selectedDish ? resolveModifiers(selectedDish, choices) : [];
  const selectedPrice = selectedDish ? selectedDish.price + selectedMods.reduce((a, m) => a + m.priceMinor, 0) : 0;
  const mapsUrl = activeBranch.mapsUrl || 'https://maps.app.goo.gl/oWPBRTTv9H7WweCMA';

  return (
    <div className={`max-w-6xl mx-auto px-margen pt-bloque lg:pt-seccion ${hayBarra ? 'pb-40 lg:pb-32' : 'pb-seccion'}`}>
      <header className="space-y-2">
        <p className="font-titulo font-semibold text-seccion text-texto-grande-suave tracking-[0.3em]" lang="ja" aria-hidden="true">
          お品書き
        </p>
        <h1 className="font-titulo font-semibold text-titulo lg:text-[3.5rem]">{t('menu.title')}</h1>
        <p className="max-w-[55ch] text-pretty">{t('menu.subtitle')}</p>
      </header>

      <CocinaDescansa className="mt-bloque max-w-2xl" />

      {/* Search, then quiet filters folded away */}
      <div className="mt-bloque grid gap-3 md:grid-cols-[1fr_auto] md:items-end">
        <div>
          <label htmlFor="carta-buscar" className="block text-nota font-bold mb-1">
            {t('menu.searchLabel')}
          </label>
          <div className="relative">
            <Search size={20} className="absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden="true" />
            <input
              id="carta-buscar"
              name="buscar"
              type="search"
              autoComplete="off"
              spellCheck={false}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t('menu.searchPlaceholder')}
              className="w-full min-h-toque bg-superficie-alta border border-borde rounded-campo pl-12 pr-4 text-cuerpo text-texto placeholder:text-texto/80 foco-linterna"
            />
          </div>
        </div>

        <details className="group relative">
          <summary className={`${botonSecundario} cursor-pointer list-none [&::-webkit-details-marker]:hidden`}>
            <SlidersHorizontal size={18} aria-hidden="true" /> {t('menu.filters')}
            {filtrosActivos > 0 && <span className="tabular-nums">({filtrosActivos})</span>}
          </summary>
          <div className="mt-3 bg-superficie rounded-hoja p-5 space-y-5 md:absolute md:z-20 md:right-0 md:top-full md:w-[28rem] md:shadow-hoja">
            <div>
              <label htmlFor="carta-orden" className="block text-nota font-bold mb-1">
                {t('menu.sortBy')}
              </label>
              <select
                id="carta-orden"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
                className="w-full min-h-toque bg-superficie-alta border border-borde rounded-campo px-3 text-texto foco-linterna"
              >
                <option value="menu">{t('menu.popularity')}</option>
                <option value="price_asc">{t('menu.priceAsc')}</option>
                <option value="price_desc">{t('menu.priceDesc')}</option>
              </select>
            </div>
            {allergenList.length > 0 && (
              <fieldset>
                <legend className="text-nota font-bold mb-2">{t('menu.allergens')}</legend>
                <div className="flex flex-wrap gap-2">
                  {allergenList.map((a) => {
                    const on = excludedAllergens.includes(a);
                    return (
                      <button
                        key={a}
                        type="button"
                        onClick={() => setExcludedAllergens((p) => (on ? p.filter((x) => x !== a) : [...p, a]))}
                        aria-pressed={on}
                        className={`inline-flex items-center gap-1.5 min-h-toque px-4 rounded-pildora text-nota foco-linterna ${
                          on ? 'border-2 border-indicador bg-superficie-alta font-bold' : 'border border-borde hover:bg-superficie-alta'
                        }`}
                      >
                        {on && <X size={16} aria-hidden="true" />}
                        {t(`allergen.${a}`)}
                      </button>
                    );
                  })}
                </div>
                <p className="text-nota mt-3">{t('menu.allergensNote')}</p>
              </fieldset>
            )}
            {filtrosActivos > 0 && (
              <button
                type="button"
                onClick={() => {
                  setExcludedAllergens([]);
                  setSortBy('menu');
                }}
                className="text-nota font-bold underline underline-offset-4 min-h-toque foco-linterna"
              >
                {t('menu.clearFilters')}
              </button>
            )}
          </div>
        </details>
      </div>

      {/* Sections: underline tabs, sticky under the header */}
      <nav
        aria-label={t('menu.sectionsLabel')}
        className="sticky top-16 z-20 -mx-margen px-margen mt-bloque bg-fondo/95 backdrop-blur-sm border-b border-divisor"
      >
        <ul className="flex gap-6 overflow-x-auto no-scrollbar overscroll-x-contain">
          {(['all', ...CATEGORIES] as Categoria[]).map((id) => {
            const on = selectedCategory === id;
            return (
              <li key={id} className="shrink-0">
                <button
                  type="button"
                  onClick={() => elegirCategoria(id)}
                  aria-pressed={on}
                  className={`min-h-toque whitespace-nowrap border-b-2 foco-linterna motion-safe:transition-colors duration-(--duracion-rapida) ${
                    on ? 'border-indicador font-bold' : 'border-transparent hover:border-borde'
                  }`}
                >
                  {t(`menu.${id}`)}
                </button>
              </li>
            );
          })}
        </ul>
      </nav>

      {loading ? (
        <ul className="mt-bloque grid gap-4 md:grid-cols-2" aria-busy="true">
          {[1, 2, 3, 4].map((i) => (
            <li key={i} className="h-40 bg-superficie rounded-hoja" />
          ))}
        </ul>
      ) : filtered.length === 0 ? (
        <p className="mt-seccion text-center max-w-[45ch] mx-auto">{t('menu.noResults')}</p>
      ) : (
        groups.map((g) => (
          <section key={g.id} aria-labelledby={`sec-${g.id}`} className={`scroll-mt-32 ${groups.length > 1 ? 'mt-seccion' : 'mt-bloque'}`}>
            <h2 id={`sec-${g.id}`} className={selectedCategory === 'all' && sortBy === 'menu' ? 'font-titulo font-semibold text-seccion' : 'sr-only'}>
              {t(`menu.${g.id}`)}
            </h2>
            {g.id === 'ramen' && <p className="mt-2 max-w-[65ch]">{t('menu.ramenNote')}</p>}
            {g.id === 'sushi' && <p className="mt-2 max-w-[65ch]">{t('menu.tempuraNote')}</p>}

            <ul className="mt-bloque grid gap-4 md:grid-cols-2">
              {g.items.map((dish) => {
                const conOpciones = !!dish.modifierGroups?.length;
                return (
                  <TarjetaLuz key={dish.id} encenderId={dish.id} className="bg-superficie rounded-hoja p-4 flex gap-4">
                    {dish.imageUrl && (
                      <button
                        type="button"
                        tabIndex={-1}
                        aria-hidden="true"
                        onClick={(e) => openDish(dish, e.currentTarget.parentElement?.querySelector<HTMLElement>('[data-ficha]') || null)}
                        className="shrink-0 w-24 sm:w-28 self-start"
                      >
                        <FotoPlato dish={dish} forma="miniatura" />
                      </button>
                    )}
                    <div className="min-w-0 flex-1 flex flex-col gap-2">
                      <h3 className="font-titulo font-semibold text-plato text-balance">
                        <button
                          type="button"
                          data-ficha
                          onClick={(e) => openDish(dish, e.currentTarget)}
                          className="text-left hover:underline underline-offset-4 foco-linterna rounded-campo"
                        >
                          {nameOf(dish, locale)}
                        </button>
                      </h3>
                      {locale !== 'ja' && jaOf(dish) && (
                        <p className="text-nota font-titulo font-semibold -mt-1" lang="ja">
                          {jaOf(dish)}
                        </p>
                      )}
                      {(dish.isNew || dish.serves || dish.spiceLevel > 0 || dish.isRaw) && (
                        <ul className="flex flex-wrap gap-1.5">
                          {dish.isNew && <li className={chip}>{t('menu.new')}</li>}
                          {dish.serves && <li className={chip}>{t('menu.serves', { n: dish.serves })}</li>}
                          {dish.spiceLevel > 0 && (
                            <li className={chip}>
                              <Flame size={14} aria-hidden="true" /> {t('menu.spicy')}
                            </li>
                          )}
                          {dish.isRaw && <li className={chip}>{t('menu.rawBadge')}</li>}
                        </ul>
                      )}
                      {descOf(dish, locale) && <p className="line-clamp-3 break-words">{descOf(dish, locale)}</p>}

                      <div className="mt-auto pt-2 flex flex-wrap items-center justify-between gap-3">
                        <Price linterna amountMinor={dish.price} className="text-precio font-bold text-acento-texto" />
                        {!dish.available ? (
                          <span className="text-nota font-bold">{t('menu.soldOut')}</span>
                        ) : cerrada ? null : (
                          // Secondary on purpose: the one amber fill is "View your order" or the sheet's "Add".
                          <button
                            type="button"
                            onClick={(e) => quickAdd(dish, e.currentTarget)}
                            aria-label={conOpciones ? t('menu.chooseNamed', { name: nameOf(dish, locale) }) : t('menu.addNamed', { name: nameOf(dish, locale) })}
                            className={botonSecundario}
                          >
                            <Plus size={18} aria-hidden="true" />
                            {conOpciones ? t('menu.customize') : t('menu.addToCart')}
                          </button>
                        )}
                      </div>
                    </div>
                  </TarjetaLuz>
                );
              })}
            </ul>
          </section>
        ))
      )}

      {/* Bottom bar: the order, or the resting kitchen. Sits above the phone navigation. */}
      {hayBarra && (
        <div className="fixed inset-x-0 z-30 bottom-[calc(4rem+env(safe-area-inset-bottom))] lg:bottom-6 px-margen pb-3 lg:pb-0 pointer-events-none">
          <div className="max-w-xl mx-auto pointer-events-auto">
            {cerrada ? (
              <div className="bg-superficie rounded-pildora shadow-hoja border border-borde pl-5 pr-2 py-2 flex items-center justify-between gap-3">
                <span className="font-bold text-nota">{t('cocina.restingTitle')}</span>
                <a href={mapsUrl} target="_blank" rel="noopener" className={`${botonSecundario} shrink-0 text-nota`}>
                  {t('home.branchOpen')} <ExternalLink size={16} aria-hidden="true" />
                </a>
              </div>
            ) : (
              <button
                type="button"
                onClick={abrirPedido}
                data-destino-pedido
                className={`${botonPrincipal} relative w-full justify-between shadow-hoja`}
              >
                <span className="inline-flex items-center gap-2 whitespace-nowrap">
                  <ShoppingBag size={20} aria-hidden="true" />
                  {t('nav.cartCount', { n: cartTotalCount })}
                </span>
                <Price linterna amountMinor={pricing.totalMinor} />
              </button>
            )}
          </div>
        </div>
      )}

      {/* "Added to your order": announced politely, shown above the bar */}
      <div aria-live="polite" className="fixed inset-x-0 z-30 bottom-[calc(8.5rem+env(safe-area-inset-bottom))] lg:bottom-24 flex justify-center pointer-events-none px-margen">
        {aviso && (
          <p className="bg-superficie-alta border border-borde rounded-pildora px-5 py-2 font-bold shadow-hoja inline-flex items-center gap-2">
            <Check size={18} className="text-exito" aria-hidden="true" /> {aviso}
          </p>
        )}
      </div>

      {/* Dish sheet with choices */}
      {selectedDish && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-6 bg-fondo/80 backdrop-blur-sm" onClick={closeDish}>
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="ficha-titulo"
            onClick={(e) => e.stopPropagation()}
            className="bg-superficie rounded-t-hoja sm:rounded-hoja shadow-hoja w-full sm:max-w-lg max-h-[92dvh] flex flex-col overscroll-contain"
          >
            <div className="overflow-y-auto overscroll-contain p-5 sm:p-6 space-y-5">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h2 id="ficha-titulo" className="font-titulo font-semibold text-seccion text-balance">
                    {nameOf(selectedDish, locale)}
                  </h2>
                  <p className="text-nota font-titulo font-semibold mt-1" lang="ja">
                    {jaOf(selectedDish)}
                    {selectedDish.names.romaji ? ` · ${selectedDish.names.romaji}` : ''}
                  </p>
                </div>
                <button
                  ref={cerrarRef}
                  type="button"
                  onClick={closeDish}
                  aria-label={t('menu.close')}
                  className="shrink-0 inline-flex items-center justify-center min-h-toque min-w-toque rounded-pildora border border-borde foco-linterna hover:bg-superficie-alta"
                >
                  <X size={20} aria-hidden="true" />
                </button>
              </div>

              {selectedDish.imageUrl && <FotoPlato dish={selectedDish} forma="ficha" prioridad />}

              {descOf(selectedDish, locale) && <p className="max-w-[65ch]">{descOf(selectedDish, locale)}</p>}
              {selectedDish.ghibli && (
                <p className="text-nota flex items-center gap-2">
                  <Film size={16} aria-hidden="true" />
                  {t('menu.inspiredBy')}: <em className="font-bold not-italic">{selectedDish.ghibli[locale] || selectedDish.ghibli.es}</em>
                </p>
              )}

              {(selectedDish.modifierGroups || []).map((g) => {
                const opts = (selectedDish.modifiers || []).filter((m) => m.group === g.id);
                const tipo = g.max === 1 ? 'radio' : 'checkbox';
                return (
                  <fieldset key={g.id}>
                    <legend className="font-bold mb-2">
                      {g.label[locale] || g.label.es}{' '}
                      <span className="text-nota font-medium">· {g.max > 1 ? t('menu.upTo', { n: g.max }) : t('menu.required')}</span>
                    </legend>
                    <div className="flex flex-wrap gap-2">
                      {opts.map((o) => {
                        const on = choices.includes(o.id);
                        const gone = !!selectedDish.soldOutModifiers?.includes(o.id);
                        return (
                          <label
                            key={o.id}
                            className={`inline-flex items-center gap-1.5 min-h-toque px-4 rounded-pildora text-nota has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-foco has-[:focus-visible]:outline-offset-2 ${
                              gone
                                ? 'border border-divisor line-through cursor-not-allowed'
                                : on
                                  ? 'border-2 border-indicador bg-superficie-alta font-bold cursor-pointer'
                                  : 'border border-borde cursor-pointer hover:bg-superficie-alta'
                            }`}
                          >
                            <input
                              type={tipo}
                              name={`opcion-${g.id}`}
                              value={o.id}
                              checked={on}
                              disabled={gone}
                              onChange={() => toggleChoice(selectedDish, o.id)}
                              className="sr-only"
                            />
                            {on && <Check size={16} aria-hidden="true" />}
                            {o.name}
                            {gone ? (
                              <span> · {t('menu.soldOutToday')}</span>
                            ) : (
                              o.priceMinor > 0 && (
                                <span className="text-acento-texto font-bold">
                                  {' '}
                                  +<Price linterna amountMinor={o.priceMinor} />
                                </span>
                              )
                            )}
                          </label>
                        );
                      })}
                    </div>
                  </fieldset>
                );
              })}

              {selectedDish.ingredients.length > 0 && (
                <div>
                  <h3 className="font-texto font-bold">{t('menu.ingredients')}</h3>
                  <p className="mt-1">{selectedDish.ingredients.join(' · ')}</p>
                </div>
              )}

              {selectedDish.allergens.length > 0 && (
                <div>
                  <h3 className="font-texto font-bold">{t('menu.allergensTitle')}</h3>
                  <ul className="mt-2 flex flex-wrap gap-1.5">
                    {selectedDish.allergens.map((a) => (
                      <li key={a} className={chip}>
                        {t(`allergen.${a}`)}
                      </li>
                    ))}
                  </ul>
                  <p className="text-nota mt-2">{t('menu.allergensNote')}</p>
                </div>
              )}
            </div>

            {/* The one amber fill of the sheet: Add, with the price of the choices */}
            <div className="border-t border-divisor p-4 sm:px-6 pb-[max(1rem,env(safe-area-inset-bottom))]">
              {!selectedDish.available ? (
                <p className="text-center font-bold">{t('menu.soldOut')}</p>
              ) : cerrada ? (
                <div className="flex items-center justify-between gap-3">
                  <span className="font-bold">{t('cocina.restingTitle')}</span>
                  <Price linterna amountMinor={selectedPrice} className="text-precio font-bold text-acento-texto" />
                </div>
              ) : (
                <button
                  type="button"
                  onClick={(e) => {
                    const dish = selectedDish;
                    // Measured before the sheet closes: the light leaves from where the button was.
                    if (commitAdd(dish, selectedMods, e.currentTarget.getBoundingClientRect())) closeDish();
                    else setSelectedDish(null);
                  }}
                  className={`${botonPrincipal} w-full justify-between`}
                >
                  <span className="inline-flex items-center gap-2">
                    <Plus size={20} aria-hidden="true" /> {t('menu.addToCart')}
                  </span>
                  <Price linterna amountMinor={selectedPrice} />
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Allergen confirmation */}
      {allergenWarning && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-margen bg-fondo/85 backdrop-blur-sm">
          <div
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="alergeno-titulo"
            aria-describedby="alergeno-detalle"
            className="bg-superficie rounded-hoja shadow-hoja max-w-sm w-full p-6 space-y-4 text-center"
          >
            <AlertTriangle size={36} className="text-error mx-auto" aria-hidden="true" />
            <h2 id="alergeno-titulo" className="font-titulo font-semibold text-plato">
              {t('menu.allergenWarningTitle')}
            </h2>
            <p id="alergeno-detalle" className="font-bold">
              {allergenWarning.dish.allergens.filter((a) => excludedAllergens.includes(a)).map((a) => t(`allergen.${a}`)).join(', ')}
            </p>
            <p className="text-nota">{t('menu.allergensNote')}</p>
            <div className="flex flex-col gap-2 pt-2">
              <button
                ref={confirmarRef}
                type="button"
                onClick={() => {
                  setAllergenWarning(null);
                  requestAnimationFrame(() => disparador.current?.focus());
                }}
                className={botonSecundario}
              >
                {t('menu.cancel')}
              </button>
              <button
                type="button"
                onClick={() => {
                  agregar(allergenWarning.dish, allergenWarning.mods);
                  setAllergenWarning(null);
                  requestAnimationFrame(() => disparador.current?.focus());
                }}
                className={botonSecundario}
              >
                {t('menu.addAnyway')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
