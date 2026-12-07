import React, { useEffect, useState } from 'react';
import { useApp } from '../../context/AppContext';
import type { RestaurantSettings } from '../../lib/types';
import { Settings2, Power, CheckCircle2 } from 'lucide-react';

/** Kitchen open/closed and the delivery terms. Every change is audited on the server. */
export const Operation: React.FC = () => {
  const { t, can } = useApp();
  const [s, setS] = useState<RestaurantSettings | null>(null);
  const [form, setForm] = useState({ nearRadiusM: '', nearFeeMinor: '', waitMinutes: '', maxDistanceM: '', taxPct: '', lat: '', lng: '' });
  const [note, setNote] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const canEdit = can('settings:manage');

  const fill = (x: RestaurantSettings) => {
    setS(x);
    setNote(x.kitchenNote || '');
    setForm({
      nearRadiusM: String(x.nearRadiusM), nearFeeMinor: String(x.nearFeeMinor), waitMinutes: String(x.waitMinutes),
      maxDistanceM: x.maxDistanceM ? String(x.maxDistanceM) : '', taxPct: String(Math.round(x.taxRate * 10000) / 100),
      lat: String(x.origin.lat), lng: String(x.origin.lng),
    });
  };
  useEffect(() => {
    fetch('/api/admin/settings').then((r) => (r.ok ? r.json() : null)).then((d) => d && fill(d.settings));
  }, []);

  const toggleKitchen = async () => {
    if (!s) return;
    setError(null);
    const r = await fetch('/api/admin/kitchen', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ open: !s.kitchenOpen, note: s.kitchenOpen ? note || undefined : undefined }) });
    const d = await r.json();
    if (!r.ok) return setError(t('dlv.err'));
    setS({ ...s, kitchenOpen: d.kitchenOpen, kitchenNote: d.kitchenNote || undefined });
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    setError(null);
    const body = {
      nearRadiusM: Number(form.nearRadiusM), nearFeeMinor: Number(form.nearFeeMinor), waitMinutes: Number(form.waitMinutes),
      maxDistanceM: form.maxDistanceM ? Number(form.maxDistanceM) : null, taxRate: Number(form.taxPct) / 100,
      origin: { lat: Number(form.lat), lng: Number(form.lng) },
    };
    const r = await fetch('/api/admin/settings', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const d = await r.json();
    if (!r.ok) return setError(`${t('dlv.err')} ${(d.issues || []).join(', ')}`);
    fill(d.settings);
    setMsg(t('ops.saved'));
  };

  if (!s) return <div className="p-6 text-sm text-[rgb(var(--muted))]">…</div>;
  const field = 'w-full bg-[rgb(var(--background))] border border-white/10 rounded-lg px-3 py-2 text-xs disabled:opacity-60';
  const input = (key: keyof typeof form, labelKey: string, extra: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <label className="space-y-1">
      <span className="text-xs text-[rgb(var(--muted))]">{t(labelKey)}</span>
      <input value={form[key]} onChange={(e) => setForm({ ...form, [key]: e.target.value })} disabled={!canEdit} className={field} {...extra} />
    </label>
  );

  return (
    <div className="p-6 space-y-6 max-w-3xl">
      <h1 className="font-display text-2xl font-bold flex items-center gap-2">
        <Settings2 size={20} className="text-[rgb(var(--primary))]" /> {t('ops.title')}
      </h1>

      <section className="card-lacquer rounded-2xl p-5 space-y-3">
        <p className="text-xs font-bold uppercase tracking-wider">{t('ops.kitchen')}</p>
        <p className={`text-sm font-semibold ${s.kitchenOpen ? 'text-[rgb(var(--jade))]' : 'text-[rgb(var(--accent))]'}`}>{s.kitchenOpen ? t('ops.open') : t('ops.closed')}</p>
        {s.kitchenOpen && <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={140} placeholder={t('ops.note')} className={field} />}
        {!s.kitchenOpen && s.kitchenNote && <p className="text-xs text-[rgb(var(--muted))]">“{s.kitchenNote}”</p>}
        <button onClick={toggleKitchen} className={`px-4 py-2.5 rounded-xl text-xs font-bold inline-flex items-center gap-2 ${s.kitchenOpen ? 'border border-[rgb(var(--accent))]/50 text-[rgb(var(--accent))]' : 'bg-[rgb(var(--primary))] text-[rgb(var(--on-primary))]'}`}>
          <Power size={14} /> {s.kitchenOpen ? t('ops.closeNow') : t('ops.openNow')}
        </button>
        <p className="text-[11px] text-[rgb(var(--muted))]">{t('ops.hoursNote')}</p>
      </section>

      {canEdit && (
        <form onSubmit={save} className="card-lacquer rounded-2xl p-5 space-y-4">
          <p className="text-xs font-bold uppercase tracking-wider">{t('ops.delivery')}</p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {input('nearRadiusM', 'ops.radius', { type: 'number', min: 100, max: 20000, required: true })}
            {input('nearFeeMinor', 'ops.fee', { type: 'number', min: 0, max: 100000, required: true })}
            {input('waitMinutes', 'ops.wait', { type: 'number', min: 1, max: 60, required: true })}
            {input('maxDistanceM', 'ops.maxDistance', { type: 'number', min: 500, max: 100000 })}
            {input('lat', 'ops.origin', { type: 'number', step: 'any', required: true })}
            <label className="space-y-1">
              <span className="text-xs text-transparent select-none">·</span>
              <input value={form.lng} onChange={(e) => setForm({ ...form, lng: e.target.value })} type="number" step="any" required className={field} />
            </label>
            {input('taxPct', 'ops.tax', { type: 'number', min: 0, max: 30, step: '0.01', required: true })}
          </div>
          <p className="text-[11px] text-[rgb(var(--muted))]">{t('ops.taxHint')}</p>
          <p className="text-[11px] text-[rgb(var(--muted))]">{t('ops.policy', { v: s.deliveryPolicyVersion })}</p>
          {error && <p className="text-xs text-[rgb(var(--accent))]">{error}</p>}
          {msg && <p className="text-xs text-[rgb(var(--jade))] flex items-center gap-1"><CheckCircle2 size={13} /> {msg}</p>}
          <button type="submit" className="px-5 py-2.5 rounded-xl bg-[rgb(var(--primary))] text-[rgb(var(--on-primary))] text-xs font-bold">{t('ops.save')}</button>
        </form>
      )}
    </div>
  );
};
