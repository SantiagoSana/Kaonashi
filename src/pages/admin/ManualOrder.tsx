import React, { useEffect, useMemo, useState } from 'react';
import { useApp } from '../../context/AppContext';
import type { MenuItem, OrderType } from '../../lib/types';
import { resolveModifiers } from '../../lib/modifiers';
import { formatCop, useRestaurantStatus } from '../../lib/useRestaurantStatus';
import { PhoneCall, Plus, Minus, Trash2, CheckCircle2 } from 'lucide-react';

type Channel = 'whatsapp' | 'telefono' | 'local';
type Pay = 'cash' | 'card' | 'qr' | 'transfer' | 'at_till';
interface Line { key: number; item: MenuItem; qty: number; mods: string[] }

/** Orders that arrive by WhatsApp, phone or at the counter. Same queue and same kitchen as the web. */
export const ManualOrder: React.FC = () => {
  const { t, locale } = useApp();
  const status = useRestaurantStatus();
  const [menu, setMenu] = useState<MenuItem[]>([]);
  const [query, setQuery] = useState('');
  const [lines, setLines] = useState<Line[]>([]);
  const [channel, setChannel] = useState<Channel>('whatsapp');
  const [type, setType] = useState<OrderType>('delivery');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [instructions, setInstructions] = useState('');
  const [distance, setDistance] = useState('');
  const [table, setTable] = useState('');
  const [note, setNote] = useState('');
  const [pay, setPay] = useState<Pay>('cash');
  const [informed, setInformed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [created, setCreated] = useState<string | null>(null);

  useEffect(() => {
    // Dishes and options whose ingredients ran out today are left out, as on the web.
    fetch('/api/menu').then((r) => r.json()).then((d) =>
      setMenu(
        (d.items || d.menu || [])
          .filter((m: MenuItem) => m.available && !m.soldOutToday)
          .map((m: MenuItem) => (m.soldOutModifiers?.length ? { ...m, modifiers: (m.modifiers || []).filter((x) => !m.soldOutModifiers!.includes(x.id)) } : m))
      )
    );
  }, []);

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    return menu.filter((m) => `${m.names.es} ${m.names.en}`.toLowerCase().includes(q)).slice(0, 8);
  }, [menu, query]);

  const radius = status?.nearRadiusM ?? 800;
  const far = type === 'delivery' && Number(distance) > radius;
  // Table and counter orders are usually charged at the till (split, mixed, tip). Deliveries need the method up front.
  const payOptions: Pay[] = type === 'delivery' ? ['cash', 'card', 'qr', 'transfer'] : ['at_till', 'cash', 'card', 'qr', 'transfer'];
  useEffect(() => {
    if (type === 'delivery' && pay === 'at_till') setPay('cash');
    if (type !== 'delivery' && channel === 'local') setPay('at_till');
  }, [type, channel]);
  const estimate = lines.reduce((sum, l) => sum + l.qty * (l.item.price + resolveModifiers(l.item, l.mods).reduce((a, m) => a + m.priceMinor, 0)), 0);

  const add = (item: MenuItem) => {
    setLines((ls) => [...ls, { key: Date.now() + Math.random(), item, qty: 1, mods: resolveModifiers(item, []).map((m) => m.id) }]);
    setQuery('');
  };
  const update = (key: number, patch: Partial<Line>) => setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l)));

  const toggleMod = (l: Line, groupId: string, modId: string, max: number) => {
    const inGroup = (l.item.modifiers || []).filter((m) => m.group === groupId).map((m) => m.id);
    let next = l.mods.filter((id) => !inGroup.includes(id) || id !== modId);
    if (max === 1) next = [...l.mods.filter((id) => !inGroup.includes(id)), modId];
    else if (!l.mods.includes(modId)) {
      const chosen = l.mods.filter((id) => inGroup.includes(id));
      next = chosen.length >= max ? l.mods : [...l.mods, modId];
    }
    update(l.key, { mods: next });
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setCreated(null);
    if (!lines.length) return setError(t('man.empty'));
    if (type === 'delivery' && !informed) return setError(t('man.policyInformed'));
    if (far && pay === 'cash') return setError(t('checkout.err_CASH_NOT_ALLOWED_FAR'));
    setBusy(true);
    try {
      const r = await fetch('/api/admin/orders/manual', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          channel, type, paymentMethod: pay,
          items: lines.map((l) => ({ menuItemId: l.item.id, qty: l.qty, selectedModifiers: l.mods.map((id) => ({ id })) })),
          guestInfo: { name, phone, address: type === 'delivery' ? address : undefined, deliveryInstructions: type === 'delivery' ? instructions || undefined : undefined },
          customerNote: note.trim() || undefined,
          tableNumber: type === 'dine_in' ? table || undefined : undefined,
          distanceM: type === 'delivery' ? Number(distance) : undefined,
        }),
      });
      const data = await r.json();
      if (!r.ok) {
        const known = ['PHONE_REQUIRED', 'ADDRESS_REQUIRED', 'ITEM_SOLD_OUT', 'LOCATION_REQUIRED', 'CASH_NOT_ALLOWED_FAR', 'OUT_OF_RANGE'];
        return setError(known.includes(data.error) ? t(`checkout.err_${data.error}`) : t('dlv.err'));
      }
      setCreated(t('man.created', { number: data.order.orderNumber }) + ` · ${formatCop(data.order.totalMinor)}`);
      setLines([]);
      setName('');
      setPhone('');
      setAddress('');
      setInstructions('');
      setDistance('');
      setTable('');
      setNote('');
      setInformed(false);
    } finally {
      setBusy(false);
    }
  };

  const field = 'w-full bg-[rgb(var(--background))] border border-white/10 rounded-lg px-3 py-2 text-xs';
  const chip = (on: boolean) => `px-3 py-1.5 rounded-full text-xs border ${on ? 'border-[rgb(var(--primary))] bg-[rgb(var(--primary))]/15 text-[rgb(var(--primary))] font-bold' : 'border-white/10 text-[rgb(var(--muted))]'}`;
  const label = (s: { es: string; en: string; ja: string }) => s[locale as 'es'] || s.es;

  return (
    <form onSubmit={submit} className="p-6 space-y-6 max-w-4xl">
      <header className="space-y-1">
        <h1 className="font-display text-2xl font-bold flex items-center gap-2">
          <PhoneCall size={20} className="text-[rgb(var(--primary))]" /> {t('man.title')}
        </h1>
        <p className="text-xs text-[rgb(var(--muted))]">{t('man.subtitle')}</p>
      </header>

      <section className="card-lacquer rounded-2xl p-5 space-y-4">
        <div className="space-y-2">
          <p className="text-xs text-[rgb(var(--muted))]">{t('man.channel')}</p>
          <div className="flex flex-wrap gap-2">
            {(['whatsapp', 'telefono', 'local'] as Channel[]).map((c) => (
              <button type="button" key={c} onClick={() => setChannel(c)} className={chip(channel === c)}>{t(`dlv.channel_${c}`)}</button>
            ))}
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {(['delivery', 'takeaway', 'dine_in'] as OrderType[]).map((o) => (
            <button type="button" key={o} onClick={() => setType(o)} className={chip(type === o)}>
              {t(o === 'delivery' ? 'checkout.delivery' : o === 'takeaway' ? 'checkout.takeaway' : 'checkout.dineIn')}
            </button>
          ))}
        </div>
      </section>

      <section className="card-lacquer rounded-2xl p-5 space-y-3">
        <p className="text-xs font-bold uppercase tracking-wider">{t('man.items')}</p>
        <div className="relative">
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t('man.search')} className={field} />
          {results.length > 0 && (
            <ul className="absolute z-10 left-0 right-0 mt-1 bg-[rgb(var(--surface))] border border-white/10 rounded-lg overflow-hidden">
              {results.map((m) => (
                <li key={m.id}>
                  <button type="button" onClick={() => add(m)} className="w-full text-left px-3 py-2 text-xs hover:bg-white/5 flex justify-between">
                    <span>{m.names.es}</span>
                    <span className="font-mono">{formatCop(m.price)}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
        {lines.map((l) => (
          <div key={l.key} className="rounded-xl border border-white/5 p-3 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-semibold">{l.item.names.es}</span>
              <div className="flex items-center gap-2">
                <button type="button" onClick={() => update(l.key, { qty: Math.max(1, l.qty - 1) })} className="p-1 rounded border border-white/10"><Minus size={12} /></button>
                <span className="font-mono text-sm w-5 text-center">{l.qty}</span>
                <button type="button" onClick={() => update(l.key, { qty: Math.min(20, l.qty + 1) })} className="p-1 rounded border border-white/10"><Plus size={12} /></button>
                <button type="button" onClick={() => setLines((ls) => ls.filter((x) => x.key !== l.key))} className="p-1 text-[rgb(var(--accent))]"><Trash2 size={14} /></button>
              </div>
            </div>
            {(l.item.modifierGroups || []).map((g) => (
              <div key={g.id} className="flex flex-wrap items-center gap-1.5">
                <span className="text-[10px] text-[rgb(var(--muted))] mr-1">{label(g.label)}</span>
                {(l.item.modifiers || []).filter((m) => m.group === g.id).map((m) => (
                  <button type="button" key={m.id} onClick={() => toggleMod(l, g.id, m.id, g.max)} className={chip(l.mods.includes(m.id))}>
                    {m.name}{m.priceMinor ? ` +${formatCop(m.priceMinor)}` : ''}
                  </button>
                ))}
              </div>
            ))}
          </div>
        ))}
        {lines.length > 0 && <p className="text-right text-sm font-mono">{formatCop(estimate)}</p>}
      </section>

      <section className="card-lacquer rounded-2xl p-5 grid grid-cols-1 sm:grid-cols-2 gap-3">
        <label className="space-y-1">
          <span className="text-xs text-[rgb(var(--muted))]">{t('checkout.name')}</span>
          <input required value={name} onChange={(e) => setName(e.target.value)} maxLength={80} className={field} />
        </label>
        <label className="space-y-1">
          <span className="text-xs text-[rgb(var(--muted))]">{t('checkout.phone')}</span>
          <input type="tel" required={type === 'delivery'} value={phone} onChange={(e) => setPhone(e.target.value)} maxLength={30} className={field} />
        </label>
        {type === 'dine_in' && (
          <label className="space-y-1">
            <span className="text-xs text-[rgb(var(--muted))]">{t('man.table')}</span>
            <input value={table} onChange={(e) => setTable(e.target.value)} maxLength={10} className={field} />
          </label>
        )}
        {type === 'delivery' && (
          <>
            <label className="space-y-1 sm:col-span-2">
              <span className="text-xs text-[rgb(var(--muted))]">{t('checkout.deliveryAddress')}</span>
              <input required value={address} onChange={(e) => setAddress(e.target.value)} maxLength={200} className={field} />
            </label>
            <label className="space-y-1">
              <span className="text-xs text-[rgb(var(--muted))]">{t('checkout.deliveryInstructions')}</span>
              <input value={instructions} onChange={(e) => setInstructions(e.target.value)} maxLength={300} className={field} />
            </label>
            <label className="space-y-1">
              <span className="text-xs text-[rgb(var(--muted))]">{t('man.distance')}</span>
              <input type="number" required min={0} max={100000} value={distance} onChange={(e) => setDistance(e.target.value)} className={field} />
              <span className="block text-[10px] text-[rgb(var(--muted))]">{t('man.distanceHint', { m: radius.toLocaleString('es-CO'), fee: formatCop(status?.nearFeeMinor ?? 2000) })}</span>
            </label>
            <label className="flex items-start gap-2 text-xs sm:col-span-2 cursor-pointer">
              <input type="checkbox" checked={informed} onChange={(e) => setInformed(e.target.checked)} className="mt-0.5 accent-[rgb(var(--primary))]" />
              {t('man.policyInformed')}
            </label>
          </>
        )}
        <label className="space-y-1 sm:col-span-2">
          <span className="text-xs text-[rgb(var(--muted))]">{t('checkout.notes')}</span>
          <textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} placeholder={t('checkout.notesHint')} className={field} />
        </label>
        <div className="sm:col-span-2 flex flex-wrap gap-2">
          {payOptions.map((p) => (
            <button type="button" key={p} disabled={p === 'cash' && far} onClick={() => setPay(p)} className={`${chip(pay === p)} disabled:opacity-30`}>
              {p === 'at_till' ? t('pos.payAtTill') : t(`checkout.pay_${p}`)}
            </button>
          ))}
        </div>
      </section>

      {error && <p className="text-xs text-[rgb(var(--accent))]">{error}</p>}
      {created && <p className="text-xs text-[rgb(var(--jade))] flex items-center gap-1.5"><CheckCircle2 size={14} /> {created}</p>}
      <button type="submit" disabled={busy} className="px-6 py-3 rounded-xl bg-[rgb(var(--primary))] text-[rgb(var(--on-primary))] font-bold text-sm disabled:opacity-50">
        {t('man.create')}
      </button>
    </form>
  );
};
