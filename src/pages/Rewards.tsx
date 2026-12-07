import React, { useEffect, useState } from 'react';
import { Link } from 'wouter';
import { useApp } from '../context/AppContext';
import { Leaf } from 'lucide-react';
import { botonPrincipal, botonSecundario, hoja, EncabezadoPagina } from '../components/linterna';
import { OmikujiModal } from '../components/OmikujiModal';

// Tiers mirror the server (src/server/app.ts → updateTier): 0 / 2.000 / 6.000 rolling points.
const TIERS = [
  { id: 'kodama', from: 0, to: 1999, kanji: '木霊' },
  { id: 'susuwatari', from: 2000, to: 5999, kanji: '煤' },
  { id: 'totoro', from: 6000, to: Infinity, kanji: '森' },
] as const;

export const Rewards: React.FC = () => {
  const { t, session, locale } = useApp();
  const num = (n: number) => new Intl.NumberFormat(locale === 'ja' ? 'ja-JP' : locale === 'en' ? 'en-US' : 'es-CO').format(n);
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
    <div className="max-w-4xl mx-auto px-margen pt-bloque lg:pt-seccion pb-seccion space-y-bloque">
      <EncabezadoPagina kanji="特典" titulo={t('rewards.title')}>
        <p>{t('rewards.subtitle')}</p>
      </EncabezadoPagina>

      {/* Your progress */}
      <section aria-labelledby="progreso-titulo" className={`${hoja} shadow-hoja p-6 sm:p-8 flex flex-col md:flex-row items-center justify-between gap-8`}>
        <div className="space-y-3 text-center md:text-left">
          {loyalty ? (
            <>
              <p className="text-nota font-bold">{t('account.tier')}</p>
              <h2 id="progreso-titulo" className="font-titulo font-semibold text-seccion">
                {t(`account.${TIERS[tierIdx].id}`)}
              </h2>
              <p>
                {t('rewards.points', { n: num(loyalty.pointsBalance) })}
                {next && ` · ${t('rewards.toNext', { n: num(next.from - points), tier: t(`account.${next.id}`) })}`}
              </p>
            </>
          ) : (
            <>
              <h2 id="progreso-titulo" className="font-titulo font-semibold text-seccion text-balance">
                {t('rewards.joinTitle')}
              </h2>
              <p className="max-w-[45ch]">{t('rewards.joinBody')}</p>
              <Link href="/account/login?returnTo=/rewards" className={`${botonPrincipal} mt-2`}>
                {t('nav.signIn')}
              </Link>
            </>
          )}
        </div>

        <div
          className="relative size-36 flex items-center justify-center shrink-0"
          role={loyalty ? 'img' : undefined}
          aria-label={loyalty && next ? `${progress} %` : undefined}
          aria-hidden={loyalty ? undefined : true}
        >
          <svg className="size-full -rotate-90" viewBox="0 0 100 100" aria-hidden="true">
            <circle cx="50" cy="50" r="40" fill="none" className="stroke-divisor" strokeWidth="7" />
            <circle
              cx="50"
              cy="50"
              r="40"
              fill="none"
              className="stroke-indicador motion-safe:transition-[stroke-dashoffset] duration-(--duracion-lenta)"
              strokeWidth="7"
              strokeDasharray="251.2"
              strokeDashoffset={251.2 - (251.2 * (loyalty ? progress : 0)) / 100}
              strokeLinecap="round"
            />
          </svg>
          <span className="absolute font-titulo font-semibold text-seccion" lang="ja" aria-hidden="true">
            {TIERS[tierIdx].kanji}
          </span>
        </div>
      </section>

      {/* Omikuji */}
      <section aria-labelledby="omikuji-seccion" className={`${hoja} p-6 sm:p-7 flex flex-col sm:flex-row items-center justify-between gap-6`}>
        <div className="space-y-2 text-center sm:text-left">
          <h2 id="omikuji-seccion" className="font-titulo font-semibold text-plato">
            {t('omikuji.title')}
          </h2>
          <p className="max-w-md">{t('omikuji.subtitle')}</p>
        </div>
        <button type="button" onClick={() => setOmikujiOpen(true)} className={`${botonSecundario} shrink-0`}>
          {t('omikuji.shakeCta')}
        </button>
      </section>
      <OmikujiModal isOpen={omikujiOpen} onClose={() => setOmikujiOpen(false)} />

      {/* Tiers */}
      <section aria-labelledby="niveles-titulo" className="space-y-4">
        <h2 id="niveles-titulo" className="font-titulo font-semibold text-seccion">
          {t('rewards.tiersTitle')}
        </h2>
        <ul className="grid gap-4 md:grid-cols-3">
          {TIERS.map((tier, i) => {
            const actual = !!loyalty && i === tierIdx;
            return (
              <li key={tier.id} aria-current={actual ? 'true' : undefined} className={`rounded-hoja p-5 space-y-2 ${actual ? 'border-2 border-indicador bg-superficie-alta' : hoja}`}>
                <div className="flex items-center justify-between gap-3">
                  <h3 className="font-titulo font-semibold text-plato">{t(`account.${tier.id}`)}</h3>
                  <span className="font-titulo font-semibold text-plato" lang="ja" aria-hidden="true">
                    {tier.kanji}
                  </span>
                </div>
                <p className="text-nota font-bold tabular-nums">
                  {tier.to === Infinity ? `${num(tier.from)}+` : `${num(tier.from)} – ${num(tier.to)}`} {t('rewards.pts')}
                </p>
                <p className="pt-2 border-t border-divisor flex gap-2">
                  <Leaf size={18} className="shrink-0 mt-1" aria-hidden="true" /> {t(`rewards.benefit_${tier.id}`)}
                </p>
              </li>
            );
          })}
        </ul>
        <p className="text-nota">{t('rewards.howPoints')}</p>
      </section>
    </div>
  );
};
