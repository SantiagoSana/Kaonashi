import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'wouter';
import { ShoppingBag, User } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { Price } from '../components/Price';
import { useCocina, useSitio } from '../components/SitioCliente';
import { IDIOMAS } from '../components/Navigation';
import { botonBorde, botonPapel, botonTinta, rotulo, COLOR_CAPITULO, kanjiCapitulo, PlatoRecortado } from '../components/carta-viva/ui';
import { FOTOS, srcSet } from '../lib/imagenesCarta';
import type { Locale, MenuItem } from '../lib/types';

/**
 * Home page, «La carta que cobra vida» (DESIGN.md, prototype docs/referencias/carta-viva).
 * Every dish, price and the kitchen status come from the server. With the kitchen closed there is
 * no button to order: the page points to today's hours on Google Maps instead.
 * Motion lives in styles/carta-viva.css (scroll timelines inside @supports, still under reduced motion).
 */

const PROTAGONISTA = 'ramen_kaonashi';
const COMBO = 'combo_totoro_alitas';
const COMBO_FOTOS = ['dish_totoro_bao', 'dish_alitas_howl'];
/** The strip follows the printed menu: one dish per chapter that has its own cut-out. */
const VISTAZO = [
  'dish_gyozas_nausicaa', 'dish_calcifer_maki', 'ramen_kodama', 'dish_totoro_bao',
  'dish_arroz_porco_rosso', 'dish_alitas_howl', 'dish_mochis', 'drink_soda_arrietty',
];

/** Marks the element with data-vivo the first time it is seen, so its ambient loop starts then. */
function useVivo<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || !('IntersectionObserver' in window)) return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          el.setAttribute('data-vivo', '');
          io.disconnect();
        }
      },
      { threshold: 0.35 }
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return ref;
}

const tieneVariantes = (d: MenuItem) => (d.modifiers || []).some((m) => m.priceMinor > 0);

export const Home: React.FC = () => {
  const { t, locale, setLocale, activeBranch, activeCoupon, cartTotalCount, session } = useApp();
  const { abrirPedido } = useSitio();
  const status = useCocina();
  const cerrada = status?.kitchenOpen === false;
  const [platos, setPlatos] = useState<MenuItem[]>([]);
  const [cargado, setCargado] = useState(false);
  const visitaRef = useRef<HTMLElement>(null);
  const tramoRef = useRef<HTMLElement>(null);
  const ramenRef = useVivo<HTMLElement>();
  const nocheRef = useVivo<HTMLDivElement>();

  useEffect(() => {
    fetch('/api/menu')
      .then((r) => r.json())
      .then((d) => setPlatos(d.items || []))
      .catch(() => {})
      .finally(() => setCargado(true));
    fetch('/api/track', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ eventId: crypto.randomUUID(), type: 'landing_view', path: '/', campaignId: activeCoupon?.campaignId }),
    }).catch(() => {});
  }, [activeCoupon]);

  // The schedule QR (/?ver=horario) lands on "ven a vernos", once the menu has settled the layout above.
  useEffect(() => {
    if (!cargado || new URLSearchParams(window.location.search).get('ver') !== 'horario') return;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const id = setTimeout(() => visitaRef.current?.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' }), 150);
    return () => clearTimeout(id);
  }, [cargado]);

  const porId = (id: string) => platos.find((p) => p.id === id);
  const nombre = (d: MenuItem) => d.names[locale] || d.names.es;
  const descripcion = (d: MenuItem) => d.descriptions[locale] || d.descriptions.es;
  const protagonistas = [porId(PROTAGONISTA), platos.find((p) => p.isNew && p.category === 'ramen') || porId('ramen_porco_pagot')].filter(
    (d, i, a): d is MenuItem => !!d && a.findIndex((x) => x?.id === d.id) === i
  );
  const vistazo = VISTAZO.map(porId).filter((d): d is MenuItem => !!d);
  const combo = porId(COMBO);
  const comboFotos = COMBO_FOTOS.map(porId).filter((d): d is MenuItem => !!d);

  const maps = activeBranch.mapsUrl || 'https://maps.app.goo.gl/oWPBRTTv9H7WweCMA';
  const wa = `https://wa.me/${activeBranch.whatsapp || '573193978815'}?text=${encodeURIComponent(t('home.whatsappMsg'))}`;
  const cuentaHref = session?.kind === 'staff' ? '/admin/dashboard' : session ? '/account' : '/account/login';

  const precio = (d: MenuItem, clase: string) =>
    tieneVariantes(d) ? (
      <span className={clase}>
        {t('portada.desde', { p: '\u0000' })
          .split('\u0000')
          .map((parte, i) => (i === 0 ? <React.Fragment key={i}>{parte}</React.Fragment> : <React.Fragment key={i}><Price linterna amountMinor={d.price} />{parte}</React.Fragment>))}
      </span>
    ) : (
      <Price linterna amountMinor={d.price} className={clase} />
    );

  /** Keyboard in the pinned strip: bring the focused card on screen by scrolling the page to its point. */
  const enfocarTarjeta = (i: number) => {
    const tramo = tramoRef.current;
    if (!tramo || !CSS.supports('animation-timeline: view()') || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const inicio = tramo.getBoundingClientRect().top + window.scrollY;
    const recorrido = tramo.offsetHeight - window.innerHeight;
    const destino = inicio + (vistazo.length > 1 ? i / (vistazo.length - 1) : 0) * recorrido;
    if (Math.abs(window.scrollY - destino) > 4) window.scrollTo({ top: destino, behavior: 'auto' });
  };

  const fraseClase = 'font-light text-frase text-balance';

  return (
    <div className="carta-viva bg-papel text-tinta font-carta font-normal text-lectura overflow-x-clip">
      {/* ---------- Hero: noodles in low light, the brand opening ---------- */}
      <section className="sobre-tinta relative h-[max(36rem,min(100svh,51.25rem))] bg-tinta text-papel overflow-clip">
        <img
          className="cv-zoom absolute inset-0 size-full object-cover"
          src={FOTOS.fideos.src}
          srcSet={srcSet(FOTOS.fideos)}
          sizes="100vw"
          width={FOTOS.fideos.w}
          height={FOTOS.fideos.h}
          alt=""
          fetchPriority="high"
          decoding="async"
        />
        {/* 70 % ink over the photo (the rule asks 60 % or more): white reading text stays above 7:1 on the lightest noodles.
            The only text on a photograph in the whole site (DESIGN.md §6). */}
        <div aria-hidden="true" className="absolute inset-0 bg-tinta/70" />

        <header className="relative max-w-6xl mx-auto px-orilla pt-4 flex items-center justify-between gap-1.5 sm:gap-2">
          <Link href="/" aria-label={t('portada.inicio')} className="inline-flex items-center min-h-12 foco-carta rounded-sm" translate="no">
            <span className="font-marca font-light text-[0.875rem] tracking-[0.24em] sm:text-[0.9375rem] sm:tracking-[0.3em]">KAONASHI</span>
          </Link>
          <nav aria-label={t('nav.mainLabel')} className="hidden lg:flex items-center gap-8">
            {[
              ['/menu', t('nav.menu')],
              ['/reservations', t('nav.reserve')],
              ['/rewards', t('nav.rewards')],
            ].map(([href, label]) => (
              <Link key={href} href={href} className="inline-flex items-center min-h-12 font-normal foco-carta rounded-sm underline-offset-8 [@media(hover:hover)]:hover:underline">
                {label}
              </Link>
            ))}
          </nav>
          <div className="flex items-center gap-1.5 sm:gap-2">
            <label className="sr-only" htmlFor="portada-idioma">
              {t('nav.language')}
            </label>
            <select
              id="portada-idioma"
              value={locale}
              onChange={(e) => setLocale(e.target.value as Locale)}
              className="min-h-12 rounded-full border border-papel/60 bg-transparent px-2.5 sm:px-3 text-etiqueta font-semibold text-papel foco-carta cursor-pointer"
            >
              {IDIOMAS.map((i) => (
                <option key={i.value} value={i.value} lang={i.lang} className="bg-tinta text-papel">
                  {i.label}
                </option>
              ))}
            </select>
            <Link href={cuentaHref} aria-label={session ? session.name : t('nav.signIn')} className="hidden lg:inline-flex items-center justify-center size-12 rounded-full border border-papel/60 foco-carta [@media(hover:hover)]:hover:bg-papel/10">
              <User size={20} aria-hidden="true" />
            </Link>
            <button
              type="button"
              onClick={abrirPedido}
              aria-label={cartTotalCount > 0 ? t('nav.cartCount', { n: cartTotalCount }) : t('nav.cartOpen')}
              className="inline-flex items-center justify-center gap-1 min-w-12 h-12 px-3 rounded-full border border-papel/60 foco-carta touch-manipulation motion-safe:active:scale-[0.97] motion-safe:transition-transform motion-safe:duration-160 [@media(hover:hover)]:hover:bg-papel/10"
            >
              <ShoppingBag size={20} aria-hidden="true" />
              {cartTotalCount > 0 && (
                <span className="text-etiqueta font-semibold tabular-nums" aria-hidden="true">
                  {cartTotalCount}
                </span>
              )}
            </button>
            {!cerrada && (
              <Link href="/menu" className={`${botonPapel} min-h-12 px-4 sm:px-5`}>
                {t('portada.pedir')}
              </Link>
            )}
          </div>
        </header>

        <div className="relative h-[calc(100%-9rem)] flex flex-col items-center justify-center gap-3.5 text-center px-5">
          <span lang="ja" className="font-kanji text-[2rem]" translate="no">
            カオナシ
          </span>
          <h1 className="cv-marca m-0 font-marca font-light text-marca leading-none tracking-(--tracking-marca) pl-[0.28em]" translate="no">
            KAONASHI
          </h1>
          <p className="font-marca font-light uppercase text-[0.9375rem] tracking-(--tracking-lema) pl-[0.55em]">{t('nav.tagline')}</p>

          {cerrada && (
            <div role="status" className="mt-6 flex flex-col items-center gap-3 max-w-md">
              <p className="font-semibold text-lectura-grande">{t('cocina.restingTitle')}</p>
              <p>{t('cocina.restingBody')}</p>
              {status?.kitchenNote && <p>{status.kitchenNote}</p>}
              <a href={maps} target="_blank" rel="noopener" className={botonPapel}>
                {t('home.rhythmCta')}
                <span className="sr-only"> {t('portada.nuevaPestana')}</span>
              </a>
            </div>
          )}
        </div>

        <div aria-hidden="true" className="absolute inset-x-0 bottom-[calc(5.5rem+env(safe-area-inset-bottom))] lg:bottom-7 flex flex-col items-center gap-2 text-[0.8125rem] tracking-[0.3em] uppercase">
          <span>{t('portada.desliza')}</span>
          <span className="cv-pista block w-px h-9 bg-papel" />
        </div>
      </section>

      {/* ---------- The phrase from the printed menu ---------- */}
      <section className="max-w-[68.75rem] mx-auto px-orilla py-aire flex flex-col gap-7">
        <p className={`cv-sube ${fraseClase}`}>{t('portada.frase1')}</p>
        <p className={`cv-sube ${fraseClase} text-cap-ramen`}>{t('portada.frase2')}</p>
        <p className={`cv-sube ${fraseClase}`}>{t('portada.frase3')}</p>
        <p className="cv-sube mt-3 max-w-[32.5rem] text-lectura-grande leading-relaxed text-pretty">{t('portada.fraseCuerpo')}</p>
      </section>

      {/* ---------- Ramen: the house bowl and the new one ---------- */}
      {protagonistas.length > 0 && (
        <section ref={ramenRef} aria-labelledby={`plato-${protagonistas[0].id}`} className="sobre-tinta relative bg-tinta text-papel px-orilla py-aire overflow-clip">
          <span
            aria-hidden="true"
            lang="ja"
            className="cv-paralaje absolute -right-[2%] top-10 font-kanji font-bold text-[clamp(11.25rem,34vw,30rem)] leading-none text-cap-ramen opacity-22 select-none"
          >
            {kanjiCapitulo('ramen')}
          </span>
          <div className="relative max-w-[73.75rem] mx-auto flex flex-col gap-30">
            {protagonistas.map((d, i) => {
              const derecha = i % 2 === 1;
              return (
                <article key={d.id} className={`flex flex-wrap items-center gap-12 ${derecha ? 'flex-wrap-reverse' : ''}`}>
                  <div className={`relative flex-[1_1_21.25rem] flex justify-center ${derecha ? 'order-2' : ''}`}>
                    {!derecha && (
                      <>
                        <span aria-hidden="true" className="cv-vapor absolute -top-8 left-[38%] w-15 h-28 rounded-full bg-papel/45 blur-[16px]" />
                        <span aria-hidden="true" className="cv-vapor absolute -top-2 left-[52%] w-12 h-25 rounded-full bg-papel/40 blur-[16px] [animation-delay:0.6s]" />
                        <span aria-hidden="true" className="cv-vapor absolute -top-10 left-[46%] w-18 h-30 rounded-full bg-papel/35 blur-[18px] [animation-delay:1.2s]" />
                      </>
                    )}
                    <PlatoRecortado
                      dish={d}
                      alt={nombre(d)}
                      sizes="(min-width: 64rem) 460px, 86vw"
                      className={`${derecha ? 'cv-der w-[min(26.25rem,80vw)]' : 'cv-izq w-[min(28.75rem,86vw)]'} relative`}
                    />
                  </div>
                  <div className="cv-sube flex-[1_1_20rem] flex flex-col gap-3">
                    {d.isNew ? (
                      <span className="self-start text-etiqueta font-semibold bg-cap-ramen rounded-full px-3 py-1">{t('portada.nuevo')}</span>
                    ) : (
                      <span lang="ja" className="font-kanji text-[1.375rem] text-brasa" aria-hidden="true">
                        {kanjiCapitulo(d.category)}
                      </span>
                    )}
                    <h2 id={`plato-${d.id}`} className="m-0 font-light text-titulo-plato leading-none nombre-plato text-balance">
                      {nombre(d)}
                    </h2>
                    <p className="text-lectura leading-relaxed text-niebla max-w-[36rem] text-pretty">{descripcion(d)}</p>
                    <div className="flex flex-wrap items-center gap-5 mt-2">
                      {precio(d, 'font-semibold text-precio tabular-nums')}
                      {!cerrada && (
                        <Link href={`/menu?plato=${d.id}`} className={botonPapel} aria-label={t('portada.elegirPlato', { plato: nombre(d) })}>
                          {t('portada.elegir')}
                        </Link>
                      )}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      )}

      {/* ---------- The menu at a glance: a strip that slides as you scroll ---------- */}
      {vistazo.length > 0 && (
        <section ref={tramoRef} id="carta" aria-labelledby="vistazo-titulo" className="cv-tramo bg-madera-clara">
          <div className="cv-fijo pt-20 pb-10 flex flex-col gap-8">
            <div className="max-w-[77.5rem] w-full mx-auto px-orilla flex flex-wrap items-end justify-between gap-4">
              <h2 id="vistazo-titulo" className="m-0 font-light text-titulo">
                {t('portada.vistazo')}
              </h2>
              <Link href="/menu" className={botonBorde}>
                {t('portada.vistazoTodo')}
              </Link>
            </div>
            <ul className="cv-carril list-none m-0">
              {vistazo.map((d, i) => (
                <li key={d.id} className="flex-[0_0_16.25rem]">
                  <Link
                    href={`/menu?plato=${d.id}`}
                    onFocus={() => enfocarTarjeta(i)}
                    className="h-full bg-papel rounded-tarjeta p-5.5 flex flex-col gap-1.5 foco-carta touch-manipulation motion-safe:transition-transform motion-safe:duration-160 motion-safe:ease-(--ease-toque) motion-safe:active:scale-[0.97] [@media(hover:hover)]:hover:-translate-y-0.5"
                  >
                    <PlatoRecortado dish={d} alt="" sizes="220px" className="w-full h-37.5!" />
                    <span lang="ja" aria-hidden="true" className={`font-kanji font-bold text-plato leading-tight ${COLOR_CAPITULO[d.category] || ''}`}>
                      {kanjiCapitulo(d.category)}
                    </span>
                    <span className="font-light text-plato nombre-plato leading-tight">{nombre(d)}</span>
                    {precio(d, 'font-semibold tabular-nums')}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </section>
      )}

      {/* ---------- A ritual to share ---------- */}
      {combo && (
        <section aria-labelledby="compartir-titulo" className="bg-papel px-orilla py-aire overflow-clip">
          <div className="max-w-[73.75rem] mx-auto flex flex-col gap-10">
            <div className="cv-sube flex flex-wrap items-baseline gap-4">
              <span lang="ja" aria-hidden="true" className="font-kanji text-[2.5rem] text-cap-rituales">
                {kanjiCapitulo('sharing')}
              </span>
              <h2 id="compartir-titulo" className="m-0 font-light text-titulo-plato">
                {t('portada.compartir')}
              </h2>
            </div>
            {comboFotos.length > 0 && (
              <div className="flex flex-wrap justify-center items-center gap-6">
                {comboFotos.map((d, i) => (
                  <PlatoRecortado
                    key={d.id}
                    dish={d}
                    alt={nombre(d)}
                    sizes={i === 0 ? '(min-width: 64rem) 440px, 84vw' : '(min-width: 64rem) 300px, 64vw'}
                    className={i === 0 ? 'cv-izq w-[min(27.5rem,84vw)]' : 'cv-der w-[min(18.75rem,64vw)]'}
                  />
                ))}
              </div>
            )}
            <div className="cv-sube flex flex-wrap justify-between items-end gap-5">
              <div className="flex flex-col gap-1.5 max-w-[32.5rem]">
                {combo.serves && <span className="text-etiqueta font-semibold text-tinta-suave">{t('menu.serves', { n: combo.serves })}</span>}
                <h3 className="m-0 font-light text-combo nombre-plato leading-tight">{nombre(combo)}</h3>
                <p className="leading-relaxed text-pretty">{descripcion(combo)}</p>
              </div>
              <div className="flex items-center gap-4.5">
                <Price linterna amountMinor={combo.price} className="font-semibold text-precio tabular-nums" />
                {!cerrada && (
                  <Link href={`/menu?plato=${combo.id}`} className={botonTinta} aria-label={t('portada.elegirPlato', { plato: nombre(combo) })}>
                    {t('portada.elegir')}
                  </Link>
                )}
              </div>
            </div>
          </div>
        </section>
      )}

      {/* ---------- Eres lo que comes ---------- */}
      <section className="px-orilla pb-aire">
        <div className="cv-sube sobre-violeta max-w-[73.75rem] mx-auto bg-violeta text-papel rounded-bloque px-10 py-16 max-sm:px-7 max-sm:py-12 flex flex-col gap-4">
          <p className={rotulo}>{t('quiz.titulo')}</p>
          <h2 className="m-0 font-light text-titulo leading-[1.05] text-balance">{t('quiz.preguntaPortada')}</h2>
          <p className="max-w-[32.5rem] leading-relaxed text-pretty">{t('quiz.invitacion')}</p>
          <Link href="/eres-lo-que-comes" className={`${botonPapel} self-start`}>
            {t('quiz.descubrir')}
          </Link>
        </div>
      </section>

      {/* ---------- Ven a vernos: evening falls on the sky-blue wall ---------- */}
      <section id="visitanos" ref={visitaRef} aria-labelledby="visita-titulo" className="cv-noche sobre-tinta relative bg-tinta text-papel px-orilla pt-50 pb-aire overflow-clip scroll-mt-4">
        <div aria-hidden="true" className="cv-cielo absolute inset-0 bg-cielo pointer-events-none" />
        <div ref={nocheRef} aria-hidden="true" className="absolute top-0 inset-x-0 flex justify-around pointer-events-none">
          {[
            { cuerda: 'h-17.5', farol: 'w-16 h-21', retraso: '0s' },
            { cuerda: 'h-7.5', farol: 'w-14 h-18.5', retraso: '0.6s' },
            { cuerda: 'h-25', farol: 'w-16 h-21', retraso: '0.3s' },
          ].map((f, i) => (
            <div key={i} className="cv-mece flex flex-col items-center" style={{ animationDelay: f.retraso }}>
              <span className={`w-0.5 ${f.cuerda} bg-[#3a3632]`} />
              <span className="w-4.5 h-2 rounded-[3px] bg-[#2a2622]" />
              <span className={`${f.farol} rounded-[40%] bg-[repeating-linear-gradient(var(--color-farol)_0_11px,var(--color-farol-sombra)_11px_13px)] shadow-[0_0_60px_rgba(255,120,60,0.55)]`} />
              <span className="w-4.5 h-2 rounded-[3px] bg-[#2a2622]" />
            </div>
          ))}
        </div>
        <div className="cv-amanece relative max-w-[73.75rem] mx-auto flex flex-wrap items-center gap-12">
          <img
            src={FOTOS.fachada.src}
            srcSet={srcSet(FOTOS.fachada)}
            sizes="(min-width: 64rem) 580px, 92vw"
            width={FOTOS.fachada.w}
            height={FOTOS.fachada.h}
            alt={t('portada.fachadaAlt')}
            loading="lazy"
            decoding="async"
            className="flex-[1_1_26.25rem] min-w-0 w-full h-[27.5rem] max-sm:h-72 object-cover rounded-foto"
          />
          <div className="flex-[1_1_21.25rem] flex flex-col gap-4.5">
            <h2 id="visita-titulo" className="m-0 font-light text-titulo-plato leading-none">
              {t('portada.venTitulo')}
            </h2>
            <p className="text-lectura-grande leading-relaxed text-pretty">
              {activeBranch.address}. {t('portada.venCuerpo')}
            </p>
            <div className="flex flex-wrap gap-3.5">
              <a href={maps} target="_blank" rel="noopener" className={botonPapel}>
                {t('portada.horarioLlegar')}
                <span className="sr-only"> {t('portada.nuevaPestana')}</span>
              </a>
              <a href={wa} target="_blank" rel="noopener noreferrer" className={`${botonBorde} [@media(hover:hover)]:hover:bg-papel/10`}>
                {t('portada.reservarWa')}
                <span className="sr-only"> {t('portada.nuevaPestana')}</span>
              </a>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
};
