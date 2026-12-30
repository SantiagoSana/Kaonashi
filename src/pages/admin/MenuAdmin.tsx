import React, { useState, useEffect } from 'react';
import { useApp } from '../../context/AppContext';
import { Price } from '../../components/Price';
import { formatCop } from '../../lib/useRestaurantStatus';
import { MenuItem, ModifierGroup } from '../../lib/types';
import { Check, ListPlus, Search, Trash2, X } from 'lucide-react';

export const MenuAdmin: React.FC = () => {
  const { t, session } = useApp();
  const [items, setItems] = useState<MenuItem[]>([]);
  const [search, setSearch] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editPrice, setEditPrice] = useState('');
  const [optionsId, setOptionsId] = useState<string | null>(null);
  const canEditOptions = session?.permissions?.includes('menu:edit_price');

  const fetchMenu = () => {
    fetch('/api/menu')
      .then((r) => r.json())
      .then((d) => setItems(d.items || []))
      .catch(() => {});
  };

  useEffect(() => {
    fetchMenu();
  }, []);

  const handleToggle86 = async (id: string) => {
    await fetch(`/api/menu/${id}/toggle-86`, { method: 'POST' });
    fetchMenu();
  };

  const handleSavePrice = async (id: string) => {
    const val = Number(editPrice);
    if (isNaN(val) || val < 0) return;

    await fetch(`/api/menu/${id}/price`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ priceMinor: val }),
    });

    setEditingId(null);
    fetchMenu();
  };

  const filtered = items.filter((item) => {
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return item.names.es?.toLowerCase().includes(q) || item.names.en?.toLowerCase().includes(q) || item.slug.includes(q);
  });

  return (
    <div className="space-y-6 pb-16">
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 border-b border-white/5 pb-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-[rgb(var(--text))]">{t('admin.menu')}</h1>
          <p className="text-xs text-[rgb(var(--muted))]">
            Edición de catálogo, precios auditados y disponibilidad operativa (86)
          </p>
        </div>
      </div>

      <div className="bg-[rgb(var(--surface))] border border-white/5 rounded-2xl p-5 space-y-4">
        <div className="relative max-w-sm">
          <Search size={16} className="absolute left-3 top-2.5 text-[rgb(var(--muted))]" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar por plato o slug..."
            className="w-full bg-[rgb(var(--background))] border border-white/10 rounded-xl pl-9 pr-3 py-1.5 text-xs focus:outline-none"
          />
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-white/5 text-[rgb(var(--muted))] uppercase text-[10px]">
              <tr>
                <th className="py-2.5 px-3">Plato</th>
                <th className="py-2.5 px-3">Categoría</th>
                <th className="py-2.5 px-3 text-right">Precio Base (COP)</th>
                <th className="py-2.5 px-3 text-center">Estado (86)</th>
                <th className="py-2.5 px-3 text-right">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {filtered.map((item) => (
                <React.Fragment key={item.id}>
                <tr className="hover:bg-white/[0.02]">
                  <td className="py-3 px-3">
                    <span className="font-medium text-[rgb(var(--text))] block">
                      {item.names.es || item.names.en}
                    </span>
                    <span className="text-[10px] text-[rgb(var(--muted))] font-mono">{item.slug}</span>
                  </td>
                  <td className="py-3 px-3 uppercase text-[10px] text-[rgb(var(--muted))]">
                    {item.category}
                  </td>
                  <td className="py-3 px-3 text-right font-mono font-bold">
                    {editingId === item.id ? (
                      <div className="flex items-center justify-end gap-1">
                        <input
                          type="number"
                          value={editPrice}
                          onChange={(e) => setEditPrice(e.target.value)}
                          className="w-24 bg-[rgb(var(--background))] border border-[rgb(var(--primary))] px-2 py-1 rounded text-right text-xs"
                        />
                        <button
                          onClick={() => handleSavePrice(item.id)}
                          className="p-1 bg-emerald-600 text-white rounded"
                        >
                          <Check size={12} />
                        </button>
                        <button
                          onClick={() => setEditingId(null)}
                          className="p-1 bg-white/10 text-white rounded"
                        >
                          <X size={12} />
                        </button>
                      </div>
                    ) : (
                      <Price amountMinor={item.price} />
                    )}
                  </td>
                  <td className="py-3 px-3 text-center">
                    <button
                      onClick={() => handleToggle86(item.id)}
                      className={`px-2.5 py-1 rounded-full text-[10px] font-bold transition-colors ${
                        item.available
                          ? 'bg-emerald-950 text-emerald-400 border border-emerald-500/30'
                          : 'bg-red-950 text-red-400 border border-red-500/30'
                      }`}
                    >
                      {item.available ? 'Disponible' : 'Agotado (86)'}
                    </button>
                    {item.available && item.soldOutToday && <span className="block mt-1 text-[10px] text-amber-400">{t('inv2.soldOutByStock')}</span>}
                  </td>
                  <td className="py-3 px-3 text-right">
                    {canEditOptions && (
                      <button
                        type="button"
                        aria-expanded={optionsId === item.id}
                        aria-label={t('opc.buttonFor', { name: item.names.es })}
                        onClick={() => setOptionsId(optionsId === item.id ? null : item.id)}
                        className="mr-2 px-2.5 py-1 bg-[rgb(var(--surface))] border border-white/10 hover:border-white/20 text-[rgb(var(--text))] rounded text-[11px] inline-flex items-center gap-1"
                      >
                        <ListPlus size={12} aria-hidden="true" />
                        {t('opc.button')}
                        {!!item.modifierGroups?.length && ` (${item.modifierGroups.length})`}
                      </button>
                    )}
                    {editingId !== item.id && (
                      <button
                        onClick={() => {
                          setEditingId(item.id);
                          setEditPrice(String(item.price));
                        }}
                        className="px-2.5 py-1 bg-[rgb(var(--surface))] border border-white/10 hover:border-white/20 text-[rgb(var(--muted))] hover:text-white rounded text-[11px]"
                      >
                        Editar Precio
                      </button>
                    )}
                  </td>
                </tr>
                {optionsId === item.id && (
                  <tr>
                    <td colSpan={5} className="p-3">
                      <DishOptions item={item} menu={items} onChange={fetchMenu} />
                    </td>
                  </tr>
                )}
                </React.Fragment>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

const choicesOf = (item: MenuItem, groupId: string) => (item.modifiers || []).filter((m) => m.group === groupId);
const readChoices = (item: MenuItem, groupId: string) =>
  choicesOf(item, groupId).map((m) => m.name + (m.priceMinor ? ` (+${formatCop(m.priceMinor)})` : '')).join(' · ');

/** The option groups of a dish: see them, copy one from another dish, or remove one that was copied. */
const DishOptions: React.FC<{ item: MenuItem; menu: MenuItem[]; onChange: () => void }> = ({ item, menu, onChange }) => {
  const { t, locale } = useApp();
  const [chosen, setChosen] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const own = item.modifierGroups || [];
  const label = (g: ModifierGroup) => g.label[locale] || g.label.es;

  // The same group is on many dishes (every ramen has the heat): each distinct list of choices shows once.
  const seen = new Set<string>();
  const available = menu.flatMap((d) =>
    (d.modifierGroups || []).flatMap((g) => {
      const key = `${g.id}|${g.min}|${g.max}|${readChoices(d, g.id)}`;
      if (g.copiedFrom || seen.has(key) || own.some((x) => x.id === g.id)) return [];
      seen.add(key);
      return [{ value: `${d.id}|${g.id}`, dish: d, group: g }];
    })
  );
  const pick = available.find((a) => a.value === chosen);

  const send = async (url: string, init: RequestInit, done: string) => {
    setBusy(true);
    setMessage(null);
    try {
      const r = await fetch(url, init);
      const data = await r.json().catch(() => ({}));
      const known = ['GROUP_ALREADY_THERE', 'OPTION_IN_RECIPE'];
      setMessage({ ok: r.ok, text: r.ok ? done : known.includes(data.error) ? t(`opc.err_${data.error}`) : t('errors.generic') });
      if (r.ok) {
        setChosen('');
        onChange();
      }
    } catch {
      setMessage({ ok: false, text: t('errors.networkError') });
    } finally {
      setBusy(false);
    }
  };

  const button = 'min-h-11 px-4 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-40';
  return (
    <section aria-label={t('opc.title', { name: item.names.es })} className="rounded-xl border border-white/10 bg-[rgb(var(--background))] p-4 space-y-4 text-left">
      <h2 className="text-sm font-bold">{t('opc.title', { name: item.names.es })}</h2>
      {own.length === 0 ? (
        <p className="text-[rgb(var(--muted))]">{t('opc.none')}</p>
      ) : (
        <ul className="space-y-2">
          {own.map((g) => (
            <li key={g.id} className="flex items-center justify-between gap-3 border-b border-white/5 pb-2">
              <div className="min-w-0">
                <p className="font-bold">
                  {label(g)} <span className="font-normal text-[rgb(var(--muted))]">· {t('opc.rule', { min: g.min, max: g.max })}</span>
                </p>
                <p className="text-[rgb(var(--muted))] break-words">{readChoices(item, g.id)}</p>
              </div>
              {g.copiedFrom && (
                <button
                  type="button"
                  disabled={busy}
                  aria-label={t('opc.removeNamed', { group: label(g) })}
                  onClick={() => send(`/api/menu/${item.id}/options/${g.id}`, { method: 'DELETE' }, t('opc.removed'))}
                  className={`${button} border border-white/15 shrink-0`}
                >
                  <Trash2 size={14} aria-hidden="true" /> {t('opc.remove')}
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {available.length > 0 && (
        <div className="space-y-2">
          <label htmlFor={`opc-${item.id}`} className="block font-bold">
            {t('opc.copyLabel')}
          </label>
          <div className="flex flex-wrap gap-2">
            <select id={`opc-${item.id}`} value={chosen} onChange={(e) => setChosen(e.target.value)} className="min-h-11 min-w-0 max-w-full flex-1 bg-[rgb(var(--surface))] border border-white/15 rounded-xl px-3 text-xs">
              <option value="">{t('opc.choose')}</option>
              {available.map((a) => (
                <option key={a.value} value={a.value}>
                  {label(a.group)} · {t('opc.from', { name: a.dish.names.es })}
                </option>
              ))}
            </select>
            <button
              type="button"
              disabled={!pick || busy}
              onClick={() =>
                send(`/api/menu/${item.id}/options`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ fromItemId: pick!.dish.id, groupId: pick!.group.id }) }, t('opc.copied'))
              }
              className={`${button} bg-[rgb(var(--primary))] text-[rgb(var(--on-primary))]`}
            >
              {t('opc.copy')}
            </button>
          </div>
          {pick && (
            <p className="text-[rgb(var(--muted))]">
              {t('opc.rule', { min: pick.group.min, max: pick.group.max })}: {readChoices(pick.dish, pick.group.id)}
            </p>
          )}
        </div>
      )}
      <p aria-live="polite" className={`font-bold ${message ? '' : 'sr-only'} ${message?.ok ? 'text-emerald-400' : 'text-red-400'}`}>
        {message?.text}
      </p>
    </section>
  );
};
