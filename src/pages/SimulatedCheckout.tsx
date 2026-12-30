import React, { useState } from 'react';
import { useApp } from '../context/AppContext';
import { formatCop } from '../lib/useRestaurantStatus';
import { CabeceraEnso } from '../components/enso/CabeceraEnso';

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
  return (
    <div className="enso en-washi en-ped en-pago">
      <CabeceraEnso />
      <div className="en-p-sim">
      <p className="en-ceja en-ceja-info">{t('sim.badge')}</p>
      <h1 className="en-disp">{t('sim.title')}</h1>
      <p>{t('sim.explain')}</p>
      <p className="en-m-precio">{formatCop(amount / 100)}</p>
      <p className="en-p-nota break-all" translate="no">
        {q.get('ref')}
      </p>
      <div className="flex flex-col gap-3">
        <button type="button" disabled={busy} onClick={() => decide('APPROVED', 'CARD')} className="en-btn en-btn-tinta">
          {t('sim.approveCard')}
        </button>
        <button type="button" disabled={busy} onClick={() => decide('APPROVED', 'NEQUI')} className="en-btn">
          {t('sim.approveNequi')}
        </button>
        <button type="button" disabled={busy} onClick={() => decide('DECLINED')} className="en-btn">
          {t('sim.decline')}
        </button>
      </div>
      {error && (
        <p role="alert" className="en-p-error">
          {error}
        </p>
      )}
      </div>
    </div>
  );
};
