import React, { useState, useEffect } from 'react';
import { useRoute, useLocation } from 'wouter';
import { useApp } from '../context/AppContext';
import { Price } from '../components/Price';
import { Campaign, Coupon, MenuItem } from '../lib/types';
import { Check, Copy, ArrowRight, Gift } from 'lucide-react';
import { botonPrincipal, botonSecundario, campo, etiqueta, hoja, Kanji, Mensaje } from '../components/linterna';
import { OmikujiModal } from '../components/OmikujiModal';

export const CampaignLanding: React.FC = () => {
  const [, params] = useRoute('/c/:slug');
  const slug = params?.slug || 'abrazo';
  const [, setLocation] = useLocation();
  const { t, locale, setActiveCoupon } = useApp();

  const [campaign, setCampaign] = useState<Campaign | null>(null);
  const [coupon, setCoupon] = useState<Coupon | null>(null);
  const [dishes, setDishes] = useState<MenuItem[]>([]);
  const [name, setName] = useState('');
  const [contact, setContact] = useState('');
  const [privacyAgreed, setPrivacyAgreed] = useState(false);
  const [marketingAgreed, setMarketingAgreed] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [claimed, setClaimed] = useState(false);
  const [copied, setCopied] = useState(false);
  const [omikujiOpen, setOmikujiOpen] = useState(false);
  const [leadError, setLeadError] = useState(false);

  useEffect(() => {
    fetch('/api/campaigns')
      .then((r) => r.json())
      .then((d) => {
        const found = d.campaigns.find((c: Campaign) => c.slug === slug);
        if (found) {
          setCampaign(found);
          const cp = d.coupons.find((c: Coupon) => c.campaignId === found.id);
          if (cp) setCoupon(cp);
        }
      })
      .catch(() => {});

    fetch('/api/menu')
      .then((r) => r.json())
      .then((d) => setDishes(d.items || []))
      .catch(() => {});

    // Ingestion funnel event: landing_view (§5.10)
    fetch('/api/track', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        eventId: crypto.randomUUID(),
        type: 'landing_view',
        path: `/c/${slug}`,
        campaignId: slug,
      }),
    }).catch(() => {});
  }, [slug]);

  const handleLeadSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!contact.trim() || !privacyAgreed) return;

    setIsSubmitting(true);
    setLeadError(false);
    try {
      const res = await fetch('/api/leads', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          campaignId: campaign?.id || slug,
          name,
          emailOrPhone: contact,
          marketingConsent: marketingAgreed,
        }),
      });
      const data = await res.json();
      if (res.ok) {
        if (data.coupon) {
          setActiveCoupon(data.coupon);
          setCoupon(data.coupon);
        }
        setClaimed(true);
      } else setLeadError(true);
    } catch {
      setLeadError(true);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleCopyCode = () => {
    if (!coupon) return;
    navigator.clipboard.writeText(coupon.code).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const regalo = coupon?.freeItemId ? dishes.find((d) => d.id === coupon.freeItemId) : undefined;
  const oferta = !coupon
    ? t('landing.offerGeneric')
    : coupon.type === 'percent'
      ? t('landing.offerPercent', { n: coupon.value / 100 })
      : regalo
        ? t('landing.offerFree', { dish: regalo.names[locale] || regalo.names.es })
        : t('landing.offerGeneric');

  return (
    <div className="px-margen pt-seccion pb-seccion">
      <section className="max-w-2xl mx-auto text-center space-y-4">
        <Kanji>贈り物</Kanji>
        <p className="text-nota font-bold">{t('landing.badge')}</p>
        <h1 className="font-titulo font-semibold text-titulo lg:text-[3.5rem] text-balance">{campaign?.name || t('landing.welcomeTitle')}</h1>
        <p className="max-w-[50ch] mx-auto text-pretty">{t('landing.heroBody')}</p>
      </section>

      <section aria-labelledby="detalle-titulo" className="max-w-lg mx-auto mt-seccion">
        <div className="relative">
          <div className="absolute inset-6 rounded-hoja shadow-linterna motion-safe:animate-respirar" aria-hidden="true" />
          <div className={`relative ${hoja} shadow-hoja p-6 sm:p-8 space-y-5`}>
            <div className="text-center space-y-2">
              <h2 id="detalle-titulo" className="font-titulo font-semibold text-seccion text-balance">
                {oferta}
              </h2>
              {coupon && (
                <p className="text-nota">
                  {t('landing.codeLabel')}:{' '}
                  <span className="font-bold tracking-wider text-precio" translate="no">
                    {coupon.code}
                  </span>
                </p>
              )}
            </div>

            {claimed ? (
              <div className="space-y-4">
                <Mensaje tipo="exito" className="text-center inline-flex w-full items-center justify-center gap-2">
                  <Check size={20} aria-hidden="true" /> {t('landing.linked')}
                </Mensaje>
                <div className="flex flex-col sm:flex-row gap-3">
                  <button type="button" onClick={handleCopyCode} className={`${botonSecundario} flex-1`}>
                    {copied ? <Check size={18} aria-hidden="true" /> : <Copy size={18} aria-hidden="true" />}
                    <span aria-live="polite">{copied ? t('landing.codeCopied') : t('landing.copyCode')}</span>
                  </button>
                  <button type="button" onClick={() => setLocation('/menu')} className={`${botonPrincipal} flex-1`}>
                    {t('landing.orderNowCta')} <ArrowRight size={20} aria-hidden="true" />
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleLeadSubmit} className="space-y-4">
                <p className="text-center">{t('landing.leadSubtitle')}</p>
                <div>
                  <label htmlFor="lead-nombre" className={etiqueta}>
                    {t('landing.nameLabel')}
                  </label>
                  <input id="lead-nombre" name="name" type="text" autoComplete="given-name" value={name} onChange={(e) => setName(e.target.value)} placeholder={t('landing.namePlaceholder')} className={campo} />
                </div>
                <div>
                  <label htmlFor="lead-contacto" className={etiqueta}>
                    {t('landing.emailPhoneLabel')}
                  </label>
                  <input
                    id="lead-contacto"
                    name="contacto"
                    type="text"
                    required
                    autoComplete="email"
                    spellCheck={false}
                    value={contact}
                    onChange={(e) => setContact(e.target.value)}
                    placeholder={t('landing.contactPlaceholder')}
                    className={campo}
                  />
                </div>
                <div className="space-y-2">
                  <label className="flex items-start gap-3 cursor-pointer min-h-toque">
                    <input type="checkbox" name="privacidad" required checked={privacyAgreed} onChange={(e) => setPrivacyAgreed(e.target.checked)} className="mt-1 size-5 shrink-0 accent-acento foco-linterna" />
                    <span className="text-nota">{t('landing.privacyNotice')}</span>
                  </label>
                  <label className="flex items-start gap-3 cursor-pointer min-h-toque">
                    <input type="checkbox" name="noticias" checked={marketingAgreed} onChange={(e) => setMarketingAgreed(e.target.checked)} className="mt-1 size-5 shrink-0 accent-acento foco-linterna" />
                    <span className="text-nota">{t('landing.marketingConsent')}</span>
                  </label>
                </div>
                {leadError && <Mensaje tipo="error">{t('errors.generic')}</Mensaje>}
                <button type="submit" disabled={isSubmitting || !privacyAgreed || !contact.trim()} className={`${botonPrincipal} w-full`}>
                  {isSubmitting ? t('landing.sending') : t('landing.claimCta')}
                </button>
              </form>
            )}
          </div>
        </div>

        <div className="mt-bloque text-center">
          <button type="button" onClick={() => setOmikujiOpen(true)} className={botonSecundario}>
            <Gift size={18} aria-hidden="true" /> {t('landing.omikujiCta')}
          </button>
        </div>

        <OmikujiModal isOpen={omikujiOpen} onClose={() => setOmikujiOpen(false)} />
      </section>

      <section aria-labelledby="como-titulo" className="max-w-3xl mx-auto mt-seccion lg:mt-24 space-y-bloque">
        <h2 id="como-titulo" className="font-titulo font-semibold text-seccion text-center">
          {t('landing.howItWorks')}
        </h2>
        <ol className="grid gap-4 sm:grid-cols-3">
          {[1, 2, 3].map((n) => (
            <li key={n} className={`${hoja} p-5 space-y-2`}>
              <h3 className="font-titulo font-semibold text-plato">{t(`landing.step${n}`)}</h3>
              <p>{t(`landing.step${n}Desc`)}</p>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
};
