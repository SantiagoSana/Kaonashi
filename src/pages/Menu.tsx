import React, { useState, useEffect, useMemo } from 'react';
import { useApp } from '../context/AppContext';
import { Price } from '../components/Price';
import { DishArt } from '../components/DishArt';
import { MenuItem, Locale } from '../lib/types';
import { resolveModifiers, SelectedModifier } from '../lib/modifiers';
import { Search, Flame, AlertTriangle, X, Plus, Users, Sparkles, Film, PauseCircle } from 'lucide-react';
import { useRestaurantStatus } from '../lib/useRestaurantStatus';

const CATEGORIES = ['sharing', 'ramen', 'sushi', 'starters', 'specials', 'desserts', 'drinks'] as const;

const nameOf = (d: MenuItem, locale: Locale) => d.names[locale] || d.names.es;
const descOf = (d: MenuItem, locale: Locale) => d.descriptions[locale] || d.descriptions.es;

export const Menu: React.FC = () => {
  const { t, locale, addToCart, activeCoupon } = useApp();
  const [dishes, setDishes] = useState<MenuItem[]>([]);
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [excludedAllergens, setExcludedAllergens] = useState<string[]>([]);
  const [sortBy, setSortBy] = useState<'menu' | 'price_asc' | 'price_desc'>('menu');
  const status = useRestaurantStatus();
  const [selectedDish, setSelectedDish] = useState<MenuItem | null>(null);
  const [choices, setChoices] = useState<string[]>([]);
  const [allergenWarning, setAllergenWarning] = useState<{ dish: MenuItem; mods: SelectedModifier[] } | null>(null);

  useEffect(() => {
    fetch('/api/menu')
      .then((r) => r.json())
      // A dish whose ingredients ran out today shows as sold out, like one the kitchen switched off.
      .then((d) => setDishes((d.items || []).map((m: MenuItem) => (m.soldOutToday ? { ...m, available: false } : m))))
      .catch(() => {});

    fetch('/api/track', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ eventId: crypto.randomUUID(), type: 'menu_view', path: '/menu', campaignId: activeCoupon?.campaignId }),
    }).catch(() => {});
  }, [activeCoupon]);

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

  const groups = selectedCategory === 'all' && sortBy === 'menu'
    ? CATEGORIES.map((c) => ({ id: c, items: filtered.filter((d) => d.category === c) })).filter((g) => g.items.length)
    : [{ id: selectedCategory, items: filtered }];

  const openDish = (dish: MenuItem) => {
    setSelectedDish(dish);
    const out = dish.soldOutModifiers || [];
    setChoices(resolveModifiers({ ...dish, modifiers: (dish.modifiers || []).filter((m) => !out.includes(m.id)) }, []).map((m) => m.id));
  };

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

  const commitAdd = (dish: MenuItem, mods: SelectedModifier[]) => {
    if (excludedAllergens.some((a) => dish.allergens.includes(a))) {
      setAllergenWarning({ dish, mods });
      return;
    }
    addToCart(dish, 1, mods);
  };

  const quickAdd = (dish: MenuItem) => {
    if (dish.modifierGroups?.length) return openDish(dish);
    commitAdd(dish, []);
  };

  const selectedMods = selectedDish ? resolveModifiers(selectedDish, choices) : [];
  const selectedPrice = selectedDish ? selectedDish.price + selectedMods.reduce((a, m) => a + m.priceMinor, 0) : 0;

  return (
    <div className="max-w-7xl mx-auto px-4 py-10 pb-24 space-y-6">
      <header className="space-y-2">
        <p className="text-xs tracking-[0.3em] uppercase text-[rgb(var(--primary))] font-display">お品書き</p>
        <h1 className="font-display text-3xl sm:text-4xl font-bold">{t('menu.title')}</h1>
        <p className="text-sm text-[rgb(var(--muted))] max-w-xl">{t('menu.subtitle')}</p>
      </header>

      {status && !status.kitchenOpen && (
        <div className="card-lacquer rounded-2xl p-4 flex items-start gap-3 border border-[rgb(var(--accent))]/30">
          <PauseCircle size={18} className="text-[rgb(var(--accent))] shrink-0 mt-0.5" />
          <p className="text-xs leading-relaxed">{status.kitchenNote || t('checkout.kitchenClosed')}</p>
        </div>
      )}

      {/* Search & sort */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search size={16} className="absolute left-3.5 top-3 text-[rgb(var(--muted))]" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={t('menu.searchPlaceholder')}
            aria-label={t('menu.searchPlaceholder')}
            className="w-full bg-[rgb(var(--surface))] border border-[rgb(var(--primary))]/15 rounded-xl pl-10 pr-4 py-2.5 text-sm focus:border-[rgb(var(--primary))] focus:outline-none placeholder:text-[rgb(var(--muted))]"
          />
        </div>
        <select
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value as any)}
          aria-label={t('menu.sortBy')}
          className="bg-[rgb(var(--surface))] border border-[rgb(var(--primary))]/15 text-xs px-3 py-2 rounded-xl focus:outline-none"
        >
          <option value="menu">{t('menu.popularity')}</option>
          <option value="price_asc">{t('menu.priceAsc')}</option>
          <option value="price_desc">{t('menu.priceDesc')}</option>
        </select>
      </div>

      {/* Allergen exclusion */}
      {allergenList.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
          <span className="text-[rgb(var(--muted))] mr-1">{t('menu.allergens')}:</span>
          {allergenList.map((a) => {
            const on = excludedAllergens.includes(a);
            return (
              <button
                key={a}
                onClick={() => setExcludedAllergens((p) => (on ? p.filter((x) => x !== a) : [...p, a]))}
                aria-pressed={on}
                className={`px-2.5 py-1 rounded-full border transition-colors ${on ? 'border-[rgb(var(--accent))] bg-[rgb(var(--accent))]/15 text-[rgb(var(--text))] line-through' : 'border-white/10 text-[rgb(var(--muted))] hover:text-[rgb(var(--text))]'}`}
              >
                {t(`allergen.${a}`)}
              </button>
            );
          })}
        </div>
      )}

      {/* Categories */}
      <nav className="sticky top-16 z-20 -mx-4 px-4 bg-[rgb(var(--background))]/90 backdrop-blur-md py-2 border-b border-[rgb(var(--primary))]/10 overflow-x-auto no-scrollbar flex gap-2">
        {['all', ...CATEGORIES].map((id) => (
          <button
            key={id}
            onClick={() => setSelectedCategory(id)}
            className={`px-4 py-2 rounded-full text-xs font-semibold whitespace-nowrap transition-all ${
              selectedCategory === id
                ? 'bg-[rgb(var(--primary))] text-[rgb(var(--on-primary))] shadow-[0_0_18px_rgb(var(--primary)/0.35)]'
                : 'bg-[rgb(var(--surface))] text-[rgb(var(--muted))] hover:text-[rgb(var(--text))] border border-white/5'
            }`}
          >
            {t(`menu.${id}`)}
          </button>
        ))}
      </nav>

      {groups.map((g) => (
        <section key={g.id} className="space-y-4 pt-2">
          {selectedCategory === 'all' && sortBy === 'menu' && (
            <div className="flex items-baseline gap-3 border-b border-[rgb(var(--primary))]/10 pb-2">
              <h2 className="font-display text-xl font-bold">{t(`menu.${g.id}`)}</h2>
            </div>
          )}
          {g.id === 'ramen' && <p className="text-xs text-[rgb(var(--muted))] italic">{t('menu.ramenNote')}</p>}
          {g.id === 'sushi' && <p className="text-xs text-[rgb(var(--muted))] italic">{t('menu.tempuraNote')}</p>}

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
            {g.items.map((dish) => (
              <article key={dish.id} className="card-lacquer rounded-2xl p-3 flex flex-col justify-between hover:border-[rgb(var(--primary))]/35 transition-all group">
                <button className="text-left space-y-3" onClick={() => openDish(dish)} aria-label={nameOf(dish, locale)}>
                  <div className="relative">
                    <DishArt dish={dish} />
                    <div className="absolute top-2 left-2 flex gap-1">
                      {dish.isNew && (
                        <span className="bg-[rgb(var(--accent))] text-white text-[10px] font-bold px-2 py-0.5 rounded-full flex items-center gap-1">
                          <Sparkles size={10} /> {t('menu.new')}
                        </span>
                      )}
                      {dish.serves && (
                        <span className="bg-black/60 border border-[rgb(var(--primary))]/40 text-[rgb(var(--primary))] text-[10px] px-2 py-0.5 rounded-full flex items-center gap-1">
                          <Users size={10} /> {t('menu.serves', { n: dish.serves })}
                        </span>
                      )}
                      {dish.spiceLevel > 0 && (
                        <span className="bg-black/60 border border-[rgb(var(--accent))]/50 text-[rgb(var(--accent))] text-[10px] px-1.5 py-0.5 rounded-full flex items-center gap-0.5">
                          <Flame size={10} />
                        </span>
                      )}
                      {dish.isRaw && (
                        <span className="bg-black/60 border border-white/20 text-[rgb(var(--text))]/80 text-[10px] px-2 py-0.5 rounded-full">{t('menu.rawBadge')}</span>
                      )}
                    </div>
                  </div>
                  <div className="px-1">
                    <h3 className="font-display text-base font-bold group-hover:text-[rgb(var(--primary))] transition-colors">{nameOf(dish, locale)}</h3>
                    {dish.names.ja && locale !== 'ja' && <p className="text-[11px] text-[rgb(var(--primary))]/70 font-display">{dish.names.ja}</p>}
                    {descOf(dish, locale) && <p className="text-xs text-[rgb(var(--muted))] line-clamp-2 mt-1">{descOf(dish, locale)}</p>}
                  </div>
                </button>

                <div className="pt-3 mt-3 px-1 border-t border-white/5 flex items-center justify-between">
                  <Price amountMinor={dish.price} className="text-base font-bold" />
                  {!dish.available ? (
                    <span className="text-xs text-[rgb(var(--muted))] border border-white/10 px-2 py-1 rounded">{t('menu.soldOut')}</span>
                  ) : (
                    <button
                      onClick={() => quickAdd(dish)}
                      className="px-3.5 py-1.5 bg-[rgb(var(--primary))] text-[rgb(var(--on-primary))] font-bold text-xs rounded-full hover:brightness-110 transition flex items-center gap-1"
                    >
                      <Plus size={14} />
                      <span>{dish.modifierGroups?.length ? t('menu.customize') : t('menu.addToCart')}</span>
                    </button>
                  )}
                </div>
              </article>
            ))}
          </div>
        </section>
      ))}

      {/* Dish sheet with choices */}
      {selectedDish && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4 bg-black/70 backdrop-blur-sm" onClick={() => setSelectedDish(null)}>
          <div
            role="dialog"
            aria-modal="true"
            aria-label={nameOf(selectedDish, locale)}
            onClick={(e) => e.stopPropagation()}
            className="card-lacquer sm:rounded-2xl rounded-t-2xl max-w-md w-full max-h-[90vh] overflow-y-auto p-5 space-y-4 relative"
          >
            <button onClick={() => setSelectedDish(null)} className="absolute top-3 right-3 z-10 p-1.5 rounded-full bg-black/40 text-[rgb(var(--muted))] hover:text-[rgb(var(--text))]" aria-label="Cerrar">
              <X size={18} />
            </button>

            <DishArt dish={selectedDish} size="lg" />

            <div>
              <div className="flex items-baseline justify-between gap-3">
                <h3 className="font-display text-xl font-bold">{nameOf(selectedDish, locale)}</h3>
                <Price amountMinor={selectedPrice} className="text-lg font-bold text-[rgb(var(--primary))] whitespace-nowrap" />
              </div>
              <p className="text-xs text-[rgb(var(--primary))]/80 font-display mt-0.5">
                {selectedDish.names.ja} {selectedDish.names.romaji ? `· ${selectedDish.names.romaji}` : ''}
              </p>
              {descOf(selectedDish, locale) && <p className="text-sm text-[rgb(var(--muted))] mt-3 leading-relaxed">{descOf(selectedDish, locale)}</p>}
              {selectedDish.ghibli && (
                <p className="text-[11px] text-[rgb(var(--text))]/70 mt-3 flex items-center gap-1.5">
                  <Film size={12} className="text-[rgb(var(--primary))]" />
                  {t('menu.inspiredBy')}: <em>{selectedDish.ghibli[locale] || selectedDish.ghibli.es}</em>
                </p>
              )}
            </div>

            {(selectedDish.modifierGroups || []).map((g) => {
              const opts = (selectedDish.modifiers || []).filter((m) => m.group === g.id);
              return (
                <fieldset key={g.id} className="space-y-2">
                  <legend className="text-xs font-semibold uppercase tracking-wider mb-2">
                    {g.label[locale] || g.label.es}{' '}
                    <span className="normal-case font-normal text-[rgb(var(--muted))]">
                      · {g.max > 1 ? t('menu.upTo', { n: g.max }) : t('menu.required')}
                    </span>
                  </legend>
                  <div className="flex flex-wrap gap-2">
                    {opts.map((o) => {
                      const on = choices.includes(o.id);
                      const gone = selectedDish.soldOutModifiers?.includes(o.id);
                      return (
                        <button
                          key={o.id}
                          type="button"
                          disabled={gone}
                          role={g.max === 1 ? 'radio' : 'checkbox'}
                          aria-checked={on}
                          onClick={() => toggleChoice(selectedDish, o.id)}
                          className={`px-3 py-1.5 rounded-full text-xs border transition-all disabled:opacity-40 disabled:line-through ${on ? 'border-[rgb(var(--primary))] bg-[rgb(var(--primary))]/15 text-[rgb(var(--text))] font-semibold' : 'border-white/10 text-[rgb(var(--muted))] hover:text-[rgb(var(--text))]'}`}
                        >
                          {o.name}
                          {gone ? <span> · {t('menu.soldOutToday')}</span> : o.priceMinor > 0 && <span className="text-[rgb(var(--primary))]"> +<Price amountMinor={o.priceMinor} /></span>}
                        </button>
                      );
                    })}
                  </div>
                </fieldset>
              );
            })}

            {selectedDish.ingredients.length > 0 && (
              <div className="space-y-1.5">
                <h4 className="text-xs font-semibold uppercase tracking-wider">{t('menu.ingredients')}</h4>
                <p className="text-xs text-[rgb(var(--muted))]">{selectedDish.ingredients.join(' · ')}</p>
              </div>
            )}

            {selectedDish.allergens.length > 0 && (
              <div className="space-y-1.5">
                <h4 className="text-xs font-semibold uppercase tracking-wider">{t('menu.allergensTitle')}</h4>
                <div className="flex flex-wrap gap-1.5">
                  {selectedDish.allergens.map((a) => (
                    <span key={a} className="text-[11px] border border-[rgb(var(--accent))]/40 text-[rgb(var(--text))]/80 px-2 py-0.5 rounded-full">
                      {t(`allergen.${a}`)}
                    </span>
                  ))}
                </div>
                <p className="text-[10px] text-[rgb(var(--muted))]">{t('menu.allergensNote')}</p>
              </div>
            )}

            {selectedDish.available && (
              <button
                onClick={() => {
                  commitAdd(selectedDish, selectedMods);
                  setSelectedDish(null);
                }}
                className="w-full py-3 bg-[rgb(var(--primary))] text-[rgb(var(--on-primary))] font-bold text-sm rounded-xl hover:brightness-110 transition flex items-center justify-center gap-2"
              >
                <Plus size={16} /> {t('menu.addToCart')} · <Price amountMinor={selectedPrice} />
              </button>
            )}
          </div>
        </div>
      )}

      {/* Allergen confirmation */}
      {allergenWarning && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm">
          <div role="alertdialog" aria-modal="true" className="card-lacquer border-[rgb(var(--accent))] rounded-2xl max-w-sm w-full p-6 space-y-4 text-center">
            <AlertTriangle size={36} className="text-[rgb(var(--accent))] mx-auto" />
            <h3 className="font-display text-lg font-bold">{t('menu.allergenWarningTitle')}</h3>
            <p className="text-xs text-[rgb(var(--muted))]">
              {allergenWarning.dish.allergens.filter((a) => excludedAllergens.includes(a)).map((a) => t(`allergen.${a}`)).join(', ')}
            </p>
            <p className="text-[11px] text-[rgb(var(--muted))]">{t('menu.allergensNote')}</p>
            <div className="flex gap-2 pt-2">
              <button onClick={() => setAllergenWarning(null)} className="flex-1 py-2 border border-white/10 text-xs font-semibold rounded-lg">
                {t('menu.cancel')}
              </button>
              <button
                onClick={() => {
                  addToCart(allergenWarning.dish, 1, allergenWarning.mods);
                  setAllergenWarning(null);
                }}
                className="flex-1 py-2 bg-[rgb(var(--accent))] text-white text-xs font-bold rounded-lg"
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
