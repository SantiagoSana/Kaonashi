import React, { useState } from 'react';
import { useApp } from '../context/AppContext';
import { formatCop } from '../lib/useRestaurantStatus';

/**
 * Development only: stands in for Wompi's checkout. The server accepts these decisions only when the simulated
 * gateway is active (never in production), and they go through the same signed-event path as Wompi's.
 */
export const SimulatedCheckout: React.FC = () => {
  const { t } = useApp();
  const q = new URLSearchParams(window.location.search);
  const amount = Number(q.get('amount') || 0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const decide = async (outcome: 'APPROVED' | 'DECLINED', method = 'CARD') => {
    setBusy(true);
    setError(null);
    const r = await fetch('/api/payments/simulated/decide', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ref: q.get('ref'), amount, sig: q.get('sig'), outcome, method }) });
    const d = await r.json().catch(() => ({}));
    setBusy(false);
    if (!r.ok) return setError(t('sim.error'));
    window.location.href = d.back || '/';
  };
  const btn = 'w-full px-4 py-3 rounded-xl text-sm font-bold disabled:opacity-50';
  return (
    <div className="max-w-sm mx-auto py-16 px-4 space-y-5 text-center">
      <p className="text-[10px] uppercase tracking-[0.3em] text-[rgb(var(--accent))]">{t('sim.badge')}</p>
      <h1 className="font-display text-2xl font-bold">{t('sim.title')}</h1>
      <p className="text-xs text-[rgb(var(--muted))]">{t('sim.explain')}</p>
      <p className="text-3xl font-bold">{formatCop(amount / 100)}</p>
      <p className="text-[11px] font-mono text-[rgb(var(--muted))]">{q.get('ref')}</p>
      <div className="space-y-2">
        <button disabled={busy} onClick={() => decide('APPROVED', 'CARD')} className={`${btn} bg-[rgb(var(--primary))] text-[rgb(var(--on-primary))]`}>{t('sim.approveCard')}</button>
        <button disabled={busy} onClick={() => decide('APPROVED', 'NEQUI')} className={`${btn} border border-[rgb(var(--primary))]/50 text-[rgb(var(--primary))]`}>{t('sim.approveNequi')}</button>
        <button disabled={busy} onClick={() => decide('DECLINED')} className={`${btn} border border-white/15 text-[rgb(var(--muted))]`}>{t('sim.decline')}</button>
      </div>
      {error && <p className="text-xs text-[rgb(var(--accent))]">{error}</p>}
    </div>
  );
};
