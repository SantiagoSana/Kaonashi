import React, { useCallback, useEffect, useState } from 'react';
import { useApp } from '../context/AppContext';
import { formatCop } from '../lib/useRestaurantStatus';

interface Slip { periodId: string; start: string; end: string; status: string; netMinor: number; paidOn: string | null }

/** Each person's own payslips: personal code + clock PIN. Nobody sees anyone else's. */
export const MyPayroll: React.FC = () => {
  const { t } = useApp();
  const [me, setMe] = useState<{ name: string; payslips: Slip[] } | null>(null);
  const [checked, setChecked] = useState(false);
  const [code, setCode] = useState('');
  const [pin, setPin] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const load = useCallback(async () => {
    const r = await fetch('/api/me');
    setMe(r.ok ? await r.json() : null);
    setChecked(true);
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  const field = 'w-full bg-[rgb(var(--background))] border border-white/10 rounded-xl px-4 py-3 text-sm';
  if (!checked) return null;
  return (
    <div className="min-h-screen p-6 max-w-md mx-auto space-y-6">
      <header className="space-y-1">
        <p className="font-display text-2xl">{t('mine.title')}</p>
        <p className="text-sm text-[rgb(var(--muted))]">{me ? t('mine.hello', { name: me.name }) : t('mine.intro')}</p>
      </header>
      {!me && (
        <form
          className="space-y-3"
          onSubmit={async (e) => {
            e.preventDefault();
            const r = await fetch('/api/me/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code, pin }) });
            const d = await r.json().catch(() => ({}));
            if (!r.ok) return setErr(d.error === 'RATE_LIMITED' ? t('clock.locked', { m: Math.ceil((d.retryAfterSeconds || 60) / 60) }) : t('mine.bad'));
            setErr(null);
            setPin('');
            load();
          }}
        >
          <input className={field} autoComplete="off" placeholder={t('mine.code')} value={code} onChange={(x) => setCode(x.target.value)} />
          <input className={field} type="password" inputMode="numeric" autoComplete="off" placeholder={t('mine.pin')} value={pin} onChange={(x) => setPin(x.target.value.replace(/\D/g, '').slice(0, 6))} />
          {err && <p className="text-sm text-[rgb(var(--accent))]">{err}</p>}
          <button disabled={code.length < 6 || pin.length < 4} className="w-full py-3 rounded-xl bg-[rgb(var(--primary))] text-[rgb(var(--on-primary))] font-bold disabled:opacity-40">{t('mine.enter')}</button>
          <p className="text-xs text-[rgb(var(--muted))]">{t('mine.help')}</p>
        </form>
      )}
      {me && (
        <div className="space-y-3">
          {me.payslips.length === 0 && <p className="text-sm text-[rgb(var(--muted))]">{t('mine.none')}</p>}
          {me.payslips.map((s) => (
            <a key={s.periodId} href={`/api/me/payslips/${s.periodId}.pdf`} target="_blank" rel="noreferrer" className="block rounded-2xl border border-white/10 p-4">
              <span className="block font-semibold">{s.start} → {s.end}</span>
              <span className="text-sm">{t('mine.net', { v: formatCop(s.netMinor) })}</span>
              <span className="block text-xs text-[rgb(var(--muted))]">{s.paidOn ? t('mine.paidOn', { d: s.paidOn }) : t('mine.notPaid')}</span>
            </a>
          ))}
          <button
            onClick={async () => {
              await fetch('/api/me/logout', { method: 'POST' });
              setMe(null);
            }}
            className="text-xs underline text-[rgb(var(--muted))]"
          >
            {t('mine.logout')}
          </button>
        </div>
      )}
    </div>
  );
};
