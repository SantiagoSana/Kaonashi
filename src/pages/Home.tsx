import { QuizEresLoQueComes } from '../components/interactivo/QuizEresLoQueComes';
import { QUIZ_JA_REVISADO } from '../lib/quiz';
import { Aparece } from '../components/interactivo/Aparece';
import { Noren } from '../components/interactivo/Noren';
import React, { useState, useEffect, useRef } from 'react';
import { Link } from 'wouter';
import { useApp } from '../context/AppContext';
import { Price } from '../components/Price';
import { FotoPlato } from '../components/FotoPlato';
import { CocinaDescansa } from '../components/CocinaDescansa';
import { MenuItem } from '../lib/types';
import { MapPin, MessageCircle, Instagram, Truck, Wallet, ArrowRight, ExternalLink } from 'lucide-react';

const botonPrincipal =
  'inline-flex items-center justify-center gap-2 min-h-toque px-6 rounded-pildora border-2 border-acento-borde bg-acento text-sobre-acento text-precio font-bold foco-linterna hover:bg-acento-hover motion-safe:transition-colors duration-(--duracion-rapida)';
const botonSecundario =
  'inline-flex items-center justify-center gap-2 min-h-toque px-5 rounded-pildora border border-borde text-texto font-bold foco-linterna hover:bg-superficie-alta motion-safe:transition-colors duration-(--duracion-rapida)';

/** Decorative kanji over a section title: large, on laca, so the soft tone keeps its contrast. */
const Kanji: React.FC<{ children: string }> = ({ children }) => (
  <p className="font-titulo font-semibold text-seccion text-texto-grande-suave tracking-[0.3em]" lang="ja" aria-hidden="true">
    {children}
  </p>
);

export const Home: React.FC = () => {
  const { t, locale, activeBranch, activeCoupon } = useApp();
  const [dishes, setDishes] = useState<MenuItem[]>([]);
  const [loading, setLoading] = useState(true);
  const visitRef = useRef<HTMLElement>(null);

  useEffect(() => {
    fetch('/api/menu')
      .then((r) => r.json())
      .then((d) => setDishes(d.items || []))
      .catch(() => {})
      .finally(() => setLoading(false));

    fetch('/api/track', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ eventId: crypto.randomUUID(), type: 'landing_view', path: '/', campaignId: activeCoupon?.campaignId }),
    }).catch(() => {});
  }, [activeCoupon]);

  // The schedule QR (/?ver=horario) lands straight on the "visit us" section.
  // Waits for the menu so the layout above has settled before scrolling.
  useEffect(() => {
    if (loading || new URLSearchParams(window.location.search).get('ver') !== 'horario') return;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const id = setTimeout(() => visitRef.current?.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' }), 150);
    return () => clearTimeout(id);
  }, [loading]);

  const name = (d: MenuItem) => d.names[locale] || d.names.es;
  const desc = (d: MenuItem) => d.descriptions[locale] || d.descriptions.es;
  const featured = dishes.find((d) => d.isNew) || dishes.find((d) => d.category === 'ramen' && d.imageUrl);
  const rituals = dishes.filter((d) => d.category === 'sharing').slice(0, 4);
  const mapsUrl = activeBranch.mapsUrl || 'https://maps.app.goo.gl/oWPBRTTv9H7WweCMA';
  const wa = `https://wa.me/${activeBranch.whatsapp || '573193978815'}?text=${encodeURIComponent(t('home.whatsappMsg'))}`;
  const igUser = activeBranch.instagram || 'kaonashi_co';
  const ig = `https://instagram.com/${igUser}`;

  return (
    <div className="pb-seccion">
      <Noren />
      {/* Hero: a table in low light. The only amber fill on this screen is "See the menu". */}
      <section className="px-margen pt-seccion lg:pt-24 pb-seccion">
        <div className="max-w-3xl mx-auto text-center space-y-5">
          <p className="text-nota font-bold">{t('home.heroEyebrow')}</p>
          <Kanji>カオナシ</Kanji>
          <h1 className="font-titulo font-semibold text-titulo lg:text-[3.5rem] text-balance">{t('home.heroTitle')}</h1>
          <p className="max-w-[48ch] mx-auto text-pretty">{t('home.heroSubhead')}</p>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-3 pt-2">
            <Link href="/menu" className={botonPrincipal}>
              {t('home.exploreMenu')}
            </Link>
            <Link href="/reservations" className={botonSecundario}>
              {t('home.bookTable')}
            </Link>
          </div>

          <CocinaDescansa className="mt-bloque" />
        </div>
      </section>

      {/* New in the kitchen: the protagonist photo carries the one glow of the page */}
      {featured && (
        <section aria-labelledby="nuevo-titulo" className="px-margen">
          <div className={`mx-auto grid gap-bloque md:items-center md:gap-12 ${featured.imageUrl ? 'max-w-5xl md:grid-cols-2' : 'max-w-2xl'}`}>
            {/* Without a real photo there is no protagonist image: nothing is drawn in its place. */}
            {featured.imageUrl && (
              <div className="relative">
                <div className="absolute inset-4 rounded-foto shadow-linterna motion-safe:animate-respirar" aria-hidden="true" />
                <FotoPlato dish={featured} forma="ficha" className="relative" />
              </div>
            )}
            <div className="space-y-4">
              <p className="text-nota font-bold">{featured.isNew ? t('home.newDishLabel') : t('home.featuredLabel')}</p>
              <h2 id="nuevo-titulo" className="font-titulo font-semibold text-seccion text-balance">
                {name(featured)}
              </h2>
              <p className="max-w-[65ch] text-pretty">{desc(featured)}</p>
              <div className="flex flex-wrap items-center gap-x-6 gap-y-3 pt-1">
                <Price linterna amountMinor={featured.price} className="text-precio font-bold text-acento-texto" />
                <Link href="/menu" className={botonSecundario}>
                  {t('home.newDishCta')} <ArrowRight size={18} aria-hidden="true" />
                </Link>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Shared rituals: a quiet list, easy to scan on a phone */}
      <section aria-labelledby="rituales-titulo" className="px-margen mt-seccion lg:mt-24">
        <div className="max-w-5xl mx-auto">
          <Aparece>
            <Kanji>共の儀</Kanji>
            <h2 id="rituales-titulo" className="font-titulo font-semibold text-seccion mt-1 text-balance">
              {t('home.todaySpecials')}
            </h2>
          </Aparece>
          <p className="mt-2 max-w-[65ch]">{t('home.todaySpecialsHint')}</p>

          {loading ? (
            <ul className="mt-bloque grid gap-4 md:grid-cols-2" aria-busy="true">
              {[1, 2, 3, 4].map((i) => (
                <li key={i} className="h-36 bg-superficie rounded-hoja" />
              ))}
            </ul>
          ) : (
            <ul className="mt-bloque grid gap-4 md:grid-cols-2">
              {rituals.map((dish) => (
                <li key={dish.id} className="bg-superficie rounded-hoja p-5 flex flex-col gap-2">
                  <div className="flex items-baseline justify-between gap-4">
                    <h3 className="font-titulo font-semibold text-plato text-balance min-w-0">{name(dish)}</h3>
                    {dish.serves && (
                      <span className="shrink-0 text-nota font-bold border border-borde rounded-pildora px-3 py-1">
                        {t('menu.serves', { n: dish.serves })}
                      </span>
                    )}
                  </div>
                  <p className="max-w-[65ch] line-clamp-3">{desc(dish)}</p>
                  <Price linterna amountMinor={dish.price} className="mt-auto pt-1 text-precio font-bold text-acento-texto" />
                </li>
              ))}
            </ul>
          )}

          <Link href="/menu" className={`${botonSecundario} mt-bloque`}>
            {t('home.ritualsLink')} <ArrowRight size={18} aria-hidden="true" />
          </Link>
        </div>
      </section>

      {/* "Eres lo que comes": hidden in Japanese until a native speaker reviews it (src/lib/quiz.ts) */}
      {(locale !== 'ja' || QUIZ_JA_REVISADO) && (
        <section aria-labelledby="quiz-titulo" className="px-margen mt-seccion lg:mt-24">
          <div className="max-w-2xl mx-auto">
            <Aparece>
              <Kanji>食</Kanji>
            </Aparece>
            <div className="mt-1">
              <QuizEresLoQueComes />
            </div>
          </div>
        </section>
      )}

      {/* Quality, not speed */}
      <section aria-labelledby="calma-titulo" className="px-margen mt-seccion lg:mt-24">
        <div className="max-w-2xl mx-auto text-center space-y-3">
          <Aparece className="space-y-3">
            <Kanji>ゆっくり</Kanji>
            <h2 id="calma-titulo" className="font-titulo font-semibold text-seccion text-balance">
              {t('home.slowTitle')}
            </h2>
          </Aparece>
          <p className="max-w-[55ch] mx-auto text-pretty">{t('home.slowBody')}</p>
        </div>
      </section>

      {/* Visit us: the schedule lives on Google Maps */}
      <section
        id="visitanos"
        ref={visitRef}
        aria-labelledby="visita-titulo"
        className="px-margen mt-seccion lg:mt-24 scroll-mt-20"
      >
        <div className="max-w-5xl mx-auto">
          <div className="bg-superficie rounded-hoja shadow-hoja p-6 md:p-10 grid gap-bloque md:grid-cols-2 md:gap-12">
            <div className="space-y-4">
              <h2 id="visita-titulo" className="font-titulo font-semibold text-seccion text-balance">
                {t('home.rhythmTitle')}
              </h2>
              <p className="max-w-[50ch]">{t('home.rhythmBody')}</p>
              <a href={mapsUrl} target="_blank" rel="noopener" className={botonSecundario}>
                {t('home.rhythmCta')} <ExternalLink size={18} aria-hidden="true" />
              </a>
            </div>
            <ul className="divide-y divide-divisor">
              {[
                { href: mapsUrl, icon: MapPin, title: activeBranch.address, hint: t('home.howToArrive') },
                { href: wa, icon: MessageCircle, title: activeBranch.phone || '319 397 8815', hint: t('home.whatsapp') },
                { href: ig, icon: Instagram, title: `@${igUser}`, hint: t('home.instagram') },
              ].map(({ href, icon: Icon, title, hint }) => (
                <li key={hint}>
                  <a href={href} target="_blank" rel="noopener noreferrer" className="flex items-start gap-4 py-4 min-h-toque foco-linterna rounded-campo group">
                    <Icon size={22} className="shrink-0 mt-0.5" aria-hidden="true" />
                    <span>
                      <span className="block font-bold group-hover:underline underline-offset-4">{title}</span>
                      <span className="block text-nota">{hint}</span>
                    </span>
                  </a>
                </li>
              ))}
            </ul>
          </div>

          <div className="grid gap-4 md:grid-cols-2 mt-4">
            {[
              { icon: Truck, title: t('home.deliveryTitle'), body: t('home.deliveryBody') },
              { icon: Wallet, title: t('home.cardTitle'), body: t('home.cardBody') },
            ].map(({ icon: Icon, title, body }) => (
              <div key={title} className="bg-superficie rounded-hoja p-5 flex gap-4">
                <Icon size={22} className="shrink-0 mt-1" aria-hidden="true" />
                <div>
                  <h3 className="font-titulo font-semibold text-plato">{title}</h3>
                  <p className="mt-1 max-w-[60ch]">{body}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Closing, as the printed menu does */}
      <section className="px-margen mt-seccion lg:mt-24">
        <figure className="max-w-2xl mx-auto text-center space-y-4">
          <Aparece>
            <blockquote className="font-titulo font-semibold text-seccion text-balance">“{t('home.careQuote')}”</blockquote>
          </Aparece>
          <figcaption className="max-w-[55ch] mx-auto text-pretty">{t('home.careQuestion')}</figcaption>
          <a href={ig} target="_blank" rel="noopener noreferrer" className={botonSecundario}>
            <Instagram size={18} aria-hidden="true" /> @{igUser}
          </a>
        </figure>
      </section>
    </div>
  );
};
