import React, { useEffect, useState } from 'react';
import { Link } from 'wouter';
import { useApp } from '../context/AppContext';
import { Sparkles, Leaf } from 'lucide-react';
import { OmikujiModal } from '../components/OmikujiModal';

// Tiers mirror the server (src/server/app.ts → updateTier): 0 / 2.000 / 6.000 rolling points.
const TIERS = [
  { id: 'kodama', from: 0, to: 1999, kanji: '木霊' },
  { id: 'susuwatari', from: 2000, to: 5999, kanji: '煤' },
  { id: 'totoro', from: 6000, to: Infinity, kanji: '森' },
] as const;

export const Rewards: React.FC = () => {
  const { t, session } = useApp();
  const [omikujiOpen, setOmikujiOpen] = useState(false);
  const [loyalty, setLoyalty] = useState<{ pointsBalance: number; rolling12mPoints: number; tier: string } | null>(null);

  useEffect(() => {
    if (session?.kind !== 'customer') return;
    fetch('/api/account')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => d?.loyalty && setLoyalty(d.loyalty))
      .catch(() => {});
  }, [session]);

  const points = loyalty?.rolling12mPoints ?? 0;
  const tierIdx = Math.max(0, TIERS.findIndex((x) => x.id === loyalty?.tier));
  const next = TIERS[tierIdx + 1];
  const progress = next ? Math.min(100, Math.round(((points - TIERS[tierIdx].from) / (next.from - TIERS[tierIdx].from)) * 100)) : 100;

  return (
    <div className="max-w-4xl mx-auto px-4 py-10 pb-24 space-y-8">
      <header className="space-y-2">
        <p className="text-xs tracking-[0.3em] uppercase text-[rgb(var(--primary))] font-display">特典</p>
        <h1 className="font-display text-3xl font-bold">{t('rewards.title')}</h1>
        <p className="text-sm text-[rgb(var(--muted))] max-w-xl">{t('rewards.subtitle')}</p>
      </header>

      {/* Your progress */}
      <div className="card-lacquer rounded-3xl p-8 flex flex-col md:flex-row items-center justify-between gap-8 relative overflow-hidden">
        <div className="absolute inset-0 bg-koshi opacity-40 pointer-events-none" />
        <div className="space-y-3 text-center md:text-left relative">
          {loyalty ? (
            <>
              <span className="text-[10px] uppercase font-bold tracking-widest text-[rgb(var(--primary))]">{t('account.tier')}</span>
              <h2 className="font-display text-3xl font-bold">{t(`account.${TIERS[tierIdx].id}`)}</h2>
              <p className="text-xs text-[rgb(var(--muted))]">
                {t('rewards.points', { n: loyalty.pointsBalance.toLocaleString('es-CO') })}
                {next && ` · ${t('rewards.toNext', { n: (next.from - points).toLocaleString('es-CO'), tier: t(`account.${next.id}`) })}`}
              </p>
            </>
          ) : (
            <>
              <h2 className="font-display text-2xl font-bold">{t('rewards.joinTitle')}</h2>
              <p className="text-xs text-[rgb(var(--muted))] max-w-sm">{t('rewards.joinBody')}</p>
              <Link href="/account/login?returnTo=/rewards" className="inline-block mt-2 px-5 py-2.5 bg-[rgb(var(--primary))] text-[rgb(var(--on-primary))] text-xs font-bold rounded-full">
                {t('nav.signIn')}
              </Link>
            </>
          )}
        </div>

        <div className="relative w-36 h-36 flex items-center justify-center shrink-0">
          <svg className="w-full h-full -rotate-90" viewBox="0 0 100 100" aria-hidden="true">
            <circle cx="50" cy="50" r="40" fill="none" stroke="rgb(var(--text) / 0.08)" strokeWidth="7" />
            <circle
              cx="50" cy="50" r="40" fill="none" stroke="rgb(var(--primary))" strokeWidth="7"
              strokeDasharray="251.2" strokeDashoffset={251.2 - (251.2 * (loyalty ? progress : 0)) / 100}
              strokeLinecap="round" className="transition-all duration-1000"
            />
          </svg>
          <span className="absolute font-display text-3xl text-[rgb(var(--primary))]">{TIERS[tierIdx].kanji}</span>
        </div>
      </div>

      {/* Omikuji */}
      <div className="card-lacquer rounded-3xl p-6 sm:p-7 flex flex-col sm:flex-row items-center justify-between gap-6 border-[rgb(var(--accent))]/30">
        <div className="space-y-2 text-center sm:text-left">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[rgb(var(--accent))]/15 text-[rgb(var(--accent))] text-xs font-semibold uppercase tracking-wider">
            <Sparkles size={14} /> {t('omikuji.title')}
          </div>
          <p className="text-xs text-[rgb(var(--muted))] max-w-md">{t('omikuji.subtitle')}</p>
        </div>
        <button onClick={() => setOmikujiOpen(true)} className="py-3 px-6 rounded-full bg-[rgb(var(--primary))] text-[rgb(var(--on-primary))] font-bold text-xs tracking-wider hover:brightness-110 active:scale-95 transition-all whitespace-nowrap shrink-0">
          {t('omikuji.shakeCta')}
        </button>
      </div>
      <OmikujiModal isOpen={omikujiOpen} onClose={() => setOmikujiOpen(false)} />

      {/* Tiers */}
      <div className="space-y-3">
        <h3 className="font-display text-lg font-bold">{t('rewards.tiersTitle')}</h3>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
          {TIERS.map((tier, i) => (
            <div key={tier.id} className={`rounded-2xl p-5 space-y-2 border ${loyalty && i === tierIdx ? 'border-[rgb(var(--primary))] bg-[rgb(var(--primary))]/10' : 'card-lacquer'}`}>
              <div className="flex items-center justify-between">
                <span className="font-display font-bold text-base">{t(`account.${tier.id}`)}</span>
                <span className="font-display text-[rgb(var(--primary))]">{tier.kanji}</span>
              </div>
              <span className="text-[10px] text-[rgb(var(--muted))]">
                {tier.to === Infinity ? `${tier.from.toLocaleString('es-CO')}+` : `${tier.from.toLocaleString('es-CO')} – ${tier.to.toLocaleString('es-CO')}`} {t('rewards.pts')}
              </span>
              <p className="text-[11px] text-[rgb(var(--muted))] pt-2 border-t border-white/5 flex gap-1.5">
                <Leaf size={12} className="text-[rgb(var(--jade))] shrink-0 mt-0.5" /> {t(`rewards.benefit_${tier.id}`)}
              </p>
            </div>
          ))}
        </div>
        <p className="text-[11px] text-[rgb(var(--muted))]">{t('rewards.howPoints')}</p>
      </div>
    </div>
  );
};
