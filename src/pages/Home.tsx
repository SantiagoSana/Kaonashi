import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'wouter';
import { ShoppingBag, User } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { Price } from '../components/Price';
import { useCocina, useSitio } from '../components/SitioCliente';
import { IDIOMAS } from '../components/Navigation';
import { kanjiCapitulo } from '../components/carta-viva/ui';
import { ENSO, FOTOS, RECORTES, recorteDe, srcSet, type Imagen } from '../lib/imagenesCarta';
import type { DishCategory, Locale, MenuItem } from '../lib/types';

/**
 * Home page, «Ensō» (DESIGN.md, prototype docs/referencias/carta-viva/index.html), section by section:
 * portada, manifiesto, ramen, la carta, para compartir, el juego and ven a vernos.
 * Every dish, price and the kitchen status come from the server. With the kitchen closed there is
 * no button to order: the page points to today's hours on Google Maps instead.
 * Motion is CSS only (styles/enso.css): transform, opacity and the ensō mask, still under reduced motion.
 */

const PROTAGONISTA = 'ramen_kaonashi';
const COMBO = 'combo_totoro_alitas';
const COMBOS_LISTA = ['combo_sushi_gyozas', 'combo_sushi_kodama', 'combo_banquete_porco'];
/** The seven chapters of the printed menu, each with its cut-out. */
const CAPITULOS: { id: DishCategory; foto: keyof typeof RECORTES }[] = [
  { id: 'starters', foto: 'gyozas' },
  { id: 'sharing', foto: 'bao' },
  { id: 'sushi', foto: 'maki' },
  { id: 'ramen', foto: 'kodama' },
  { id: 'specials', foto: 'arroz' },
  { id: 'desserts', foto: 'mochis' },
  { id: 'drinks', foto: 'bebidas' },
];

/** Marks the element with data-vivo the first time it is seen, so its ambient motion (steam) starts then. */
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
      { threshold: 0.4 }
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return ref;
}

const tieneVariantes = (d: MenuItem) => (d.modifiers || []).some((m) => m.priceMinor > 0);
const tienePicante = (d: MenuItem) => (d.modifiers || []).some((m) => m.group === 'spice');

/** «un plato puede ser *refugio*…»: the words between asterisks go in violet italics. */
const conCursivas = (texto: string) =>
  texto.split('*').map((parte, i) => (i % 2 === 1 ? <em key={i}>{parte}</em> : <React.Fragment key={i}>{parte}</React.Fragment>));

const Img: React.FC<{ img: Imagen; sizes: string; className?: string; alt?: string; prioridad?: boolean }> = ({ img, sizes, className, alt = '', prioridad }) => (
  <img
    src={img.src}
    srcSet={srcSet(img)}
    sizes={sizes}
    width={img.w}
    height={img.h}
    alt={alt}
    aria-hidden={alt ? undefined : true}
    loading={prioridad ? 'eager' : 'lazy'}
    fetchPriority={prioridad ? 'high' : undefined}
    decoding="async"
    className={className}
  />
);

export const Home: React.FC = () => {
  const { t, locale, setLocale, activeBranch, activeCoupon, cartTotalCount, session } = useApp();
  const { abrirPedido } = useSitio();
  const status = useCocina();
  const cerrada = status?.kitchenOpen === false;
  const [platos, setPlatos] = useState<MenuItem[]>([]);
  const [cargado, setCargado] = useState(false);
  const visitaRef = useRef<HTMLElement>(null);
  const ramenRef = useVivo<HTMLElement>();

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
  const combo = porId(COMBO);
  const combosLista = COMBOS_LISTA.map(porId).filter((d): d is MenuItem => !!d);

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

  const elegir = (d: MenuItem, clase: string) =>
    !cerrada && (
      <Link href={`/menu?plato=${d.id}`} className={clase} aria-label={t('portada.elegirPlato', { plato: nombre(d) })}>
        {t('portada.elegir')}
      </Link>
    );

  return (
    <div className="enso">
      {/* ---------- Portada: noodles in low light, the brand opening ---------- */}
      <section className="en-portada en-oscuro">
        <Img img={FOTOS.fideos} sizes="100vw" className="en-z" prioridad />
        {/* The only text on a photograph in the site, under the prototype's ink veil. */}
        <div className="en-velo" aria-hidden="true" />
        <header className="en-nav">
          <Link href="/" aria-label={t('portada.inicio')} className="en-logo" translate="no">
            KAONASHI
          </Link>
          <nav aria-label={t('nav.mainLabel')} className="en-nav-der">
            <Link href="/menu" className="en-nav-link en-solo-ancho">
              {t('portada.laCarta')}
            </Link>
            <label className="sr-only" htmlFor="portada-idioma">
              {t('nav.language')}
            </label>
            <select id="portada-idioma" value={locale} onChange={(e) => setLocale(e.target.value as Locale)} className="en-idioma">
              {IDIOMAS.map((i) => (
                <option key={i.value} value={i.value} lang={i.lang}>
                  {i.label}
                </option>
              ))}
            </select>
            <Link href={cuentaHref} aria-label={session ? session.name : t('nav.signIn')} className="en-btn en-btn-claro en-btn-icono en-solo-ancho">
              <User size={18} strokeWidth={1.5} aria-hidden="true" />
            </Link>
            <button
              type="button"
              onClick={abrirPedido}
              aria-label={cartTotalCount > 0 ? t('nav.cartCount', { n: cartTotalCount }) : t('nav.cartOpen')}
              className="en-btn en-btn-claro en-btn-icono"
            >
              <ShoppingBag size={18} strokeWidth={1.5} aria-hidden="true" />
              {cartTotalCount > 0 && (
                <span className="en-num" aria-hidden="true">
                  {cartTotalCount}
                </span>
              )}
            </button>
            {!cerrada && (
              <Link href="/menu" className="en-btn en-btn-claro">
                {t('portada.pedir')}
              </Link>
            )}
          </nav>
        </header>
        <div className="en-portada-centro">
          <span lang="ja" className="en-kanji en-kana" translate="no">
            カオナシ
          </span>
          <h1 className="en-marca" translate="no">
            KAONASHI
          </h1>
          <span className="en-filete" aria-hidden="true" />
          <p className="en-ceja">{t('nav.tagline')}</p>
          {cerrada && (
            <div role="status" className="en-descanso">
              <p className="en-disp">{t('cocina.restingTitle')}</p>
              <p>{t('cocina.restingBody')}</p>
              {status?.kitchenNote && <p>{status.kitchenNote}</p>}
              <a href={maps} target="_blank" rel="noopener" className="en-btn en-btn-lleno">
                {t('home.rhythmCta')}
                <span className="sr-only"> {t('portada.nuevaPestana')}</span>
              </a>
            </div>
          )}
        </div>
        <div className="en-pista en-ceja" aria-hidden="true">
          <span>{t('portada.desliza')}</span>
          <i />
        </div>
      </section>

      {/* ---------- Manifiesto: the phrase from the printed menu, a bowl inside the ensō ---------- */}
      <section className="en-washi en-manifiesto">
        <div className="en-cont en-man-grid">
          <div className="en-man-txt">
            <p className="en-ceja en-rv">{t('portada.manCeja')}</p>
            <h2 className="en-disp en-man-h en-rv">{conCursivas(t('portada.manTitulo'))}</h2>
            <p className="en-man-p en-rv">{t('portada.manCuerpo')}</p>
          </div>
          <div className="en-man-arte" aria-hidden="true">
            <Img img={ENSO.tinta} sizes="(min-width: 900px) 560px, 92vw" className="en-enso en-traza" />
            <Img img={RECORTES.kodama} sizes="(min-width: 900px) 350px, 58vw" className="en-cuenco en-asienta" />
          </div>
        </div>
      </section>

      {/* ---------- Ramen on ink: the house bowl and the new one ---------- */}
      {protagonistas.length > 0 && (
        <section ref={ramenRef} aria-labelledby="ramen-titulo" className="en-ramen en-oscuro">
          <span lang="ja" className="en-kanji en-ramen-kanji en-par" aria-hidden="true">
            {kanjiCapitulo('ramen')}
          </span>
          <div className="en-cont">
            <header className="en-ramen-cab en-rv">
              <div>
                <span className="en-ceja">{t('portada.capitulo', { n: '04' })}</span>
                <h2 id="ramen-titulo" className="en-disp en-ramen-h">
                  {t('portada.ramenTitulo')}
                </h2>
              </div>
              <span lang="ja" className="en-sello" aria-hidden="true">
                {kanjiCapitulo('ramen')}
              </span>
            </header>
            {protagonistas.map((d, i) => {
              const r = recorteDe(d.id);
              const casa = i === 0;
              return (
                <article key={d.id} className={`en-plato ${casa ? '' : 'en-plato-inv'}`}>
                  <div className="en-plato-arte">
                    {casa && (
                      <>
                        <Img img={ENSO.hueso} sizes="(min-width: 900px) 520px, 92vw" className="en-enso en-traza" />
                        <span className="en-vapor" aria-hidden="true" style={{ left: '36%' }} />
                        <span className="en-vapor" aria-hidden="true" style={{ left: '50%', animationDelay: '0.8s' }} />
                        <span className="en-vapor" aria-hidden="true" style={{ left: '43%', animationDelay: '1.6s' }} />
                      </>
                    )}
                    {r && (
                      <Img
                        img={r}
                        alt={nombre(d)}
                        sizes={casa ? '(min-width: 900px) 345px, 60vw' : '(min-width: 900px) 460px, 80vw'}
                        className={`en-plato-img ${casa ? '' : 'en-plato-solo'} en-asienta`}
                      />
                    )}
                  </div>
                  <div className="en-plato-txt en-rv">
                    {d.isNew ? (
                      <span className="en-ceja en-ceja-info en-nuevo">{t('portada.nuevo')}</span>
                    ) : (
                      <span lang="ja" className="en-kanji en-plato-k">
                        {kanjiCapitulo(d.category)} · {d.names.ja}
                      </span>
                    )}
                    <h3 className="en-disp en-plato-n en-minus">{nombre(d)}</h3>
                    <p>
                      {descripcion(d)}
                      {tienePicante(d) && <> {t('portada.picante')}</>}
                    </p>
                    <div className="en-precio-fila">
                      {precio(d, 'en-precio')}
                      {elegir(d, 'en-btn en-btn-claro')}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      )}

      {/* ---------- La carta: seven chapters, as printed ---------- */}
      <section id="carta" aria-labelledby="carta-titulo" className="en-washi en-carta">
        <div className="en-cont">
          <header className="en-carta-cab">
            <div className="en-rv">
              <span className="en-ceja">{t('portada.cartaCeja')}</span>
              <h2 id="carta-titulo" className="en-disp en-carta-h">
                {t('portada.cartaTitulo')}
              </h2>
            </div>
            <p className="en-carta-p en-rv">{t('portada.cartaCuerpo')}</p>
          </header>
          <ul className="en-caps">
            {CAPITULOS.map((c, i) => (
              <li key={c.id} className="en-rv">
                <Link href={`/menu?cat=${c.id}`} className="en-cap">
                  <div className="en-cap-foto">
                    <Img img={RECORTES[c.foto]} sizes="(min-width: 900px) 240px, 40vw" />
                  </div>
                  <div className="en-cap-pie">
                    <span className="en-ceja en-num-cap" aria-hidden="true">
                      {String(i + 1).padStart(2, '0')}
                    </span>
                    <span lang="ja" className="en-kanji en-cap-k" aria-hidden="true">
                      {kanjiCapitulo(c.id)}
                    </span>
                    <span className="en-disp en-cap-n">{t(`portada.cap_${c.id}`)}</span>
                  </div>
                </Link>
              </li>
            ))}
            <li className="en-rv">
              <Link href="/menu" className="en-cap en-cap-todo">
                <div className="en-cap-foto">
                  <Img img={ENSO.tinta} sizes="(min-width: 900px) 240px, 40vw" />
                  <span className="en-disp en-todo-t" style={{ whiteSpace: 'pre-line' }}>
                    <em>{t('portada.verToda')}</em>
                  </span>
                </div>
                <div className="en-cap-pie">
                  <span className="en-ceja en-ceja-info en-num-cap">{platos.length > 0 ? t('portada.platos', { n: platos.length }) : '\u00a0'}</span>
                  <span className="en-disp en-cap-n" aria-hidden="true">
                    →
                  </span>
                </div>
              </Link>
            </li>
          </ul>
        </div>
      </section>

      {/* ---------- Para compartir: one ritual in full, three more in a list ---------- */}
      {combo && (
        <section aria-labelledby="compartir-titulo" className="en-compartir">
          <div className="en-cont en-comp-grid">
            <div className="en-comp-arte" aria-hidden="true">
              <span className="en-comp-disco" />
              <Img img={RECORTES.bao} sizes="(min-width: 900px) 445px, 68vw" className="en-comp-bao" />
              <Img img={RECORTES.alitas} sizes="(min-width: 900px) 300px, 46vw" className="en-comp-alitas" />
            </div>
            <div className="en-comp-txt">
              <div className="en-comp-cab en-rv">
                <div>
                  <span className="en-ceja">{t('portada.compCeja')}</span>
                  <h2 id="compartir-titulo" className="en-disp en-comp-h">
                    {t('portada.compTitulo')}
                  </h2>
                </div>
                <span lang="ja" className="en-sello" aria-hidden="true">
                  {kanjiCapitulo('sharing')}
                </span>
              </div>
              <div className="en-destacado en-rv">
                {combo.serves && <span className="en-ceja en-ceja-info">{t('menu.serves', { n: combo.serves })}</span>}
                <h3 className="en-disp en-comp-n en-minus">{nombre(combo)}</h3>
                <p>{descripcion(combo)}</p>
                <div className="en-precio-fila">
                  {precio(combo, 'en-precio')}
                  {elegir(combo, 'en-btn')}
                </div>
              </div>
              {combosLista.length > 0 && (
                <ul className="en-lista en-rv">
                  {combosLista.map((d) => (
                    <li key={d.id}>
                      <Link href={`/menu?plato=${d.id}`}>
                        <span className="en-nom en-minus">
                          {nombre(d)}
                          {d.serves && <i>{t('menu.serves', { n: d.serves }).toLowerCase()}</i>}
                        </span>
                        <span className="en-puntos" aria-hidden="true" />
                        {precio(d, 'en-val')}
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </section>
      )}

      {/* ---------- El juego: «Eres lo que comes» on violet night ---------- */}
      <section aria-labelledby="juego-titulo" className="en-juego en-oscuro">
        <div className="en-juego-arte" aria-hidden="true">
          <Img img={ENSO.hueso} sizes="(min-width: 900px) 920px, 150vw" className="en-enso en-traza" />
        </div>
        <div className="en-juego-txt en-rv">
          <span className="en-ceja">{t('portada.juegoCeja')}</span>
          <h2 id="juego-titulo" className="en-disp en-juego-h">
            <em>{t('quiz.preguntaPortada')}</em>
          </h2>
          <p>{t('quiz.invitacion')}</p>
          <Link href="/eres-lo-que-comes" className="en-btn en-btn-lleno">
            {t('quiz.descubrir')}
          </Link>
        </div>
      </section>

      {/* ---------- Ven a vernos: the front of the restaurant inside the arch ---------- */}
      <section id="visitanos" ref={visitaRef} aria-labelledby="visita-titulo" className="en-visita en-oscuro">
        <div className="en-cont en-visita-grid">
          <div className="en-arco en-rv">
            <Img img={FOTOS.fachada} sizes="(min-width: 900px) 460px, 90vw" alt={t('portada.fachadaAlt')} />
          </div>
          <div className="en-visita-txt en-rv">
            <span className="en-ceja">{t('portada.visitaCeja')}</span>
            <h2 id="visita-titulo" className="en-disp en-visita-h">
              {t('portada.venTitulo')}
            </h2>
            <span className="en-filete" aria-hidden="true" />
            <p className="en-dir">{activeBranch.address}</p>
            <p>{t('portada.venCuerpo')}</p>
            <div className="en-botones">
              <a href={maps} target="_blank" rel="noopener" className="en-btn en-btn-lleno">
                {t('portada.horarioLlegar')}
                <span className="sr-only"> {t('portada.nuevaPestana')}</span>
              </a>
              <a href={wa} target="_blank" rel="noopener noreferrer" className="en-btn en-btn-claro">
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
