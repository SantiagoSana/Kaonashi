import React from 'react';
import { useApp } from '../context/AppContext';
import { useRestaurantStatus, formatCop } from '../lib/useRestaurantStatus';
import { DELIVERY_POLICY_VERSION } from '../lib/delivery';

// "Tiempos humanos": the delivery policy, told in the brand's order: values → why → rules → consequences → human close.
// The numbers come from the live settings, so the page always says what the server enforces.
export const HumanTimes: React.FC = () => {
  const { t } = useApp();
  const s = useRestaurantStatus();
  const m = (s?.nearRadiusM ?? 800).toLocaleString('es-CO');
  const fee = formatCop(s?.nearFeeMinor ?? 2000);
  const min = s?.waitMinutes ?? 10;
  const section = 'card-lacquer rounded-2xl p-6 space-y-3';
  const h2 = 'font-display text-lg font-bold';
  const p = 'text-sm leading-relaxed text-[rgb(var(--muted))]';

  return (
    <article className="max-w-2xl mx-auto px-4 py-12 pb-24 space-y-6">
      <header className="space-y-3 text-center">
        <p className="text-xs tracking-[0.3em] uppercase text-[rgb(var(--primary))] font-display">{t('policy.kicker')}</p>
        <h1 className="font-display text-3xl font-bold">{t('policy.title')}</h1>
        <p className="text-sm text-[rgb(var(--muted))] max-w-md mx-auto">{t('policy.lead')}</p>
      </header>

      <section className={section}>
        <h2 className={h2}>{t('policy.valuesTitle')}</h2>
        <p className={p}>{t('policy.values')}</p>
      </section>

      <section className={section}>
        <h2 className={h2}>{t('policy.whyTitle')}</h2>
        <p className={p}>{t('policy.why')}</p>
      </section>

      <section className={section}>
        <h2 className={h2}>{t('policy.rulesTitle')}</h2>
        <ul className={`${p} list-disc pl-5 space-y-2`}>
          <li>{t('policy.ruleNear', { m, fee })}</li>
          <li>{t('policy.ruleFar')}</li>
          <li>{t('policy.rulePoint')}</li>
          <li>{t('policy.ruleNotices')}</li>
          <li>{t('policy.ruleWait', { min })}</li>
        </ul>
      </section>

      <section className={section}>
        <h2 className={h2}>{t('policy.outcomeTitle')}</h2>
        <p className={p}>{t('policy.outcomeIntro', { min })}</p>
        <ol className={`${p} list-decimal pl-5 space-y-2`}>
          <li>{t('policy.outcome1')}</li>
          <li>{t('policy.outcome2')}</li>
          <li>{t('policy.outcome3')}</li>
        </ol>
      </section>

      <p className="text-center font-display text-base leading-relaxed px-4">{t('policy.closing')}</p>
      <p className="text-center text-[10px] text-[rgb(var(--muted))]">{t('policy.version', { v: s?.policyVersion ?? DELIVERY_POLICY_VERSION })}</p>
    </article>
  );
};
