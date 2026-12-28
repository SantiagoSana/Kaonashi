import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'wouter';
import { Check, X } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { Price } from '../components/Price';
import { useCocina, useSitio } from '../components/SitioCliente';
import { IDIOMAS } from '../components/Navigation';
import { kanjiCapitulo } from '../components/carta-viva/ui';
import { numCapitulo } from '../components/enso/MesaCarta';
import { ENSO, RECORTES, recorteDe, srcSet, type Imagen } from '../lib/imagenesCarta';
import {
  BEBIDAS_CALIENTES,
  KANJI_CALIENTES,
  KANJI_PERSONAS,
  KANJI_PLATO,
  conOpciones,
  opcionesEnLinea,
  tienePreciosDistintos,
  variantes,
} from '../lib/cartaImpresa';
import { cartLineKey, resolveModifiers } from '../lib/modifiers';
import { useDialogo } from '../lib/useDialogo';
import type { DishCategory, Locale, MenuItem } from '../lib/types';

/**
 * The menu, «Ensō» (DESIGN.md, prototype docs/referencias/carta-viva/carta.html): seven chapters on one page,
 * as in the printed menu. Dishes with a photo each (starters, ramen, specials), lists with one reference
 * photo (rituals, sushi, mochis and hot drinks) and the drinks in two columns.
 * Dishes, prices, choices and the kitchen status come from the server. With the kitchen closed nothing
 * on the page orders: no Add, no counter, no order bar.
 */

const CAPITULOS: DishCategory[] = ['starters', 'sharing', 'sushi', 'ramen', 'specials', 'desserts', 'drinks'];
const CON_FOTO: DishCategory[] = ['starters', 'ramen', 'specials'];
const idCapitulo = (c: string) => `cap-${c}`;

const Img: React.FC<{ img: Imagen; sizes: string; className?: string; alt?: string }> = ({ img, sizes, className, alt = '' }) => (
  <img src={img.src} srcSet={srcSet(img)} sizes={sizes} width={img.w} height={img.h} alt={alt} loading="lazy" decoding="async" className={className} />
);

/** Follows the chapter under the sticky bars, for the ink line of the chapter bar. */
function useCapituloActivo(ids: string) {
  const [activo, setActivo] = useState('');
  useEffect(() => {
    if (!ids) return;
    const secciones = ids.split(' ').flatMap((id) => document.getElementById(idCapitulo(id)) || []);
    const primera = secciones[0]?.id || '';
    setActivo((a) => (secciones.some((s) => s.id === a) ? a : primera));
    // A thin band just below the bars: the chapter that crosses it is the one being read.
    // The bottom margin is a share of the height, so it survives a rotation of the phone.
    const io = new IntersectionObserver(
      (entradas) =>
        entradas.forEach((e) => {
          // The intro, above the chapters, counts as the first one.
          if (e.isIntersecting) setActivo(e.target.id || primera);
        }),
      { rootMargin: '-25% 0px -74% 0px' }
    );
    const intro = document.querySelector('.en-m-intro');
    [...(intro ? [intro] : []), ...secciones].forEach((s) => io.observe(s));
    return () => io.disconnect();
  }, [ids]);
  return activo;
}

export const Menu: React.FC = () => {
  const { t, locale, setLocale, session, cart, addToCart, updateCartQty, activeCoupon, cartTotalCount, pricing, activeBranch } = useApp();
  const status = useCocina();
  const { abrirPedido, setBarraPedido } = useSitio();
  const cerrada = status?.kitchenOpen === false;

  const [dishes, setDishes] = useState<MenuItem[]>([]);
  const [estado, setEstado] = useState<'cargando' | 'listo' | 'error'>('cargando');
  const [busqueda, setBusqueda] = useState('');
  const [excluidos, setExcluidos] = useState<string[]>([]);
  const [ficha, setFicha] = useState<MenuItem | null>(null);
  const [choices, setChoices] = useState<string[]>([]);
  const [aviso, setAviso] = useState('');
  const avisoTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const hojaRef = useRef<HTMLDivElement>(null);
  const navRef = useRef<HTMLElement>(null);

  useEffect(() => {
    fetch('/api/menu')
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error('menu'))))
      .then((d) => {
        // A dish whose ingredients ran out today shows as sold out, like one the kitchen switched off.
        setDishes((d.items || []).map((m: MenuItem) => (m.soldOutToday ? { ...m, available: false } : m)));
        setEstado('listo');
      })
      .catch(() => setEstado((e) => (e === 'listo' ? e : 'error')));

    fetch('/api/track', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ eventId: crypto.randomUUID(), type: 'menu_view', path: '/menu', campaignId: activeCoupon?.campaignId }),
    }).catch(() => {});
  }, [activeCoupon]);

  const hayBarra = !cerrada && cartTotalCount > 0;
  useEffect(() => {
    setBarraPedido(hayBarra);
    return () => setBarraPedido(false);
  }, [hayBarra, setBarraPedido]);

  useEffect(() => () => clearTimeout(avisoTimer.current), []);

  const nombre = (d: MenuItem) => d.names[locale] || d.names.es;
  const descripcion = (d: MenuItem) => d.descriptions[locale] || d.descriptions.es;
  /** The printed Japanese beside a dish. In Japanese the name itself is already there. */
  const kanji = (d: MenuItem) => (locale === 'ja' ? undefined : KANJI_PLATO[d.id]);

  // ---------- Search and allergens ----------
  const alergenos = useMemo(() => [...new Set(dishes.flatMap((d) => d.allergens))].sort(), [dishes]);
  const visibles = dishes.filter((d) => {
    if (excluidos.some((a) => d.allergens.includes(a))) return false;
    const q = busqueda.trim().toLowerCase();
    if (!q) return true;
    return [d.names.es, d.names.en, d.names.ja, d.names.romaji, d.descriptions.es, d.descriptions.en, d.ghibli?.es, d.ghibli?.en, ...d.ingredients]
      .filter(Boolean)
      .join(' ')
      .toLowerCase()
      .includes(q);
  });
  const capitulos = CAPITULOS.map((id, i) => ({ id, n: i + 1, platos: visibles.filter((d) => d.category === id) })).filter((c) => c.platos.length);
  const filtros = excluidos.length + (busqueda.trim() ? 1 : 0);

  // ---------- Chapter bar ----------
  const activo = useCapituloActivo(capitulos.map((c) => c.id).join(' '));
  useEffect(() => {
    // Phones: the bar scrolls sideways to keep the current chapter in sight.
    const nav = navRef.current;
    const a = nav?.querySelector<HTMLElement>('[aria-current]');
    if (!nav || !a) return;
    const suave = !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    nav.scrollTo({ left: a.offsetLeft - (nav.clientWidth - a.offsetWidth) / 2, behavior: suave ? 'smooth' : 'auto' });
  }, [activo]);

  // ---------- The order ----------
  const cantidad = (d: MenuItem) => cart.reduce((n, l) => (l.item.id === d.id ? n + l.qty : n), 0);
  const ultimaLinea = (d: MenuItem) => cart.filter((l) => l.item.id === d.id).at(-1);

  /** «Agregar» turns into the counter and back: keep the keyboard on that dish's control. */
  const enfocarAccion = (id: string) =>
    setTimeout(() => {
      const botones = document.querySelectorAll<HTMLElement>(`[data-accion="${id}"] button`);
      botones[botones.length - 1]?.focus();
    }, 50);

  const agregar = (d: MenuItem, mods = resolveModifiers(d, [])) => {
    // The counter announces its own changes; the first one has no counter yet.
    if (!cantidad(d)) {
      setAviso(`${t('menu.added')}: ${nombre(d)}`);
      clearTimeout(avisoTimer.current);
      avisoTimer.current = setTimeout(() => setAviso(''), 2500);
      enfocarAccion(d.id);
    }
    addToCart(d, 1, mods);
  };

  const quitar = (d: MenuItem) => {
    const linea = ultimaLinea(d);
    if (!linea) return;
    if (cantidad(d) === 1) enfocarAccion(d.id);
    updateCartQty(cartLineKey(d.id, linea.selectedModifiers), linea.qty - 1);
  };

  // ---------- Dish sheet ----------
  const abrirFicha = (d: MenuItem) => {
    const agotadas = d.soldOutModifiers || [];
    // Asking for one more starts from the last choices; they can be changed before adding.
    const previas = (ultimaLinea(d)?.selectedModifiers || []).map((m) => m.id);
    setChoices(resolveModifiers({ ...d, modifiers: (d.modifiers || []).filter((m) => !agotadas.includes(m.id)) }, previas).map((m) => m.id));
    setFicha(d);
  };
  const cerrarFicha = () => setFicha(null);
  useDialogo(!!ficha, hojaRef, cerrarFicha);

  const toggleChoice = (d: MenuItem, modId: string) => {
    const mod = d.modifiers?.find((m) => m.id === modId);
    const grupo = d.modifierGroups?.find((g) => g.id === mod?.group);
    if (!mod || !grupo || d.soldOutModifiers?.includes(modId)) return;
    setChoices((prev) => {
      const delGrupo = prev.filter((id) => d.modifiers?.find((m) => m.id === id)?.group === grupo.id);
      if (prev.includes(modId)) return delGrupo.length > grupo.min ? prev.filter((id) => id !== modId) : prev;
      if (grupo.max === 1) return [...prev.filter((id) => !delGrupo.includes(id)), modId];
      if (delGrupo.length >= grupo.max) return [...prev.filter((id) => id !== delGrupo[0]), modId];
      return [...prev, modId];
    });
  };
  const elegidas = ficha ? resolveModifiers(ficha, choices) : [];
  const precioFicha = ficha ? ficha.price + elegidas.reduce((a, m) => a + m.priceMinor, 0) : 0;

  // Links from outside, once the menu is here: ?plato=<id> opens that dish, ?cat=<chapter> goes to that chapter.
  const enlace = useRef(true);
  useEffect(() => {
    if (!dishes.length || !enlace.current) return;
    enlace.current = false;
    const params = new URLSearchParams(window.location.search);
    const plato = dishes.find((d) => d.id === params.get('plato'));
    if (plato) abrirFicha(plato);
    const destino = window.location.hash.slice(1) || idCapitulo(params.get('cat') || plato?.category || '');
    document.getElementById(destino)?.scrollIntoView({ block: 'start', behavior: 'auto' });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dishes]);

  // ---------- Pieces ----------
  const precio = (d: MenuItem) =>
    tienePreciosDistintos(d) ? (
      <span className="en-m-precio">
        {t('portada.desde', { p: '\u0000' })
          .split('\u0000')
          .map((parte, i) => (
            <React.Fragment key={i}>
              {i > 0 && <Price linterna amountMinor={d.price} />}
              {parte && <small>{parte}</small>}
            </React.Fragment>
          ))}
      </span>
    ) : (
      <Price linterna amountMinor={d.price} className="en-m-precio" />
    );

  /** «Agregar», «Elegir» or the counter. Nothing while the kitchen is closed. */
  const accion = (d: MenuItem, redondo = false) => {
    if (!d.available) return <span className="en-m-agotado">{t('menu.soldOut')}</span>;
    if (cerrada) return null;
    const n = cantidad(d);
    const elegir = conOpciones(d);
    const name = nombre(d);
    const sumar = () => (elegir ? abrirFicha(d) : agregar(d));
    return (
      <div data-accion={d.id} className="contents">
        {n > 0 ? (
          <div role="group" aria-label={`${t('cart.quantity')}: ${name}`} className="en-m-paso">
            <button type="button" onClick={() => quitar(d)} aria-label={t('cart.less', { name })}>
              −
            </button>
            <span aria-live="polite">{n}</span>
            <button type="button" onClick={sumar} aria-label={t(elegir ? 'menu.chooseNamed' : 'cart.more', { name })}>
              +
            </button>
          </div>
        ) : (
          <button type="button" onClick={sumar} aria-label={t(elegir ? 'menu.chooseNamed' : 'menu.addNamed', { name })} className={`en-btn ${redondo ? 'en-m-mas' : ''}`}>
            {redondo ? '+' : elegir ? t('menu.customize') : t('menu.addToCart')}
          </button>
        )}
      </div>
    );
  };

  const nombreBoton = (d: MenuItem) => (
    <button type="button" onClick={() => abrirFicha(d)} aria-haspopup="dialog" className="en-m-nombre">
      {nombre(d)}
    </button>
  );
  const enJapones = (d: MenuItem) =>
    kanji(d) && (
      <span lang="ja" className="en-kanji en-m-k">
        {kanji(d)}
      </span>
    );
  const nuevo = (d: MenuItem) => d.isNew && <span className="en-ceja en-ceja-info en-m-nuevo">{t('portada.nuevo')}</span>;
  const preciosPorOpcion = (d: MenuItem) => {
    const lista = variantes(d, locale);
    return (
      lista.length > 0 && (
        <p className="en-m-meta">
          {lista.map((v, i) => (
            <React.Fragment key={v.precio}>
              {i > 0 && ' · '}
              {v.nombre} <Price linterna amountMinor={v.precio} />
            </React.Fragment>
          ))}
        </p>
      )
    );
  };

  const foto = (d: MenuItem) => {
    const recorte = recorteDe(d.id);
    const sizes = '(min-width: 1200px) 330px, (min-width: 700px) 28vw, 42vw';
    if (recorte) {
      return (
        <div className="en-m-foto">
          <Img img={recorte} sizes={sizes} alt={nombre(d)} />
        </div>
      );
    }
    // No photo yet: the ensō with the chapter's kanji. Never a white box, never a drawing.
    return (
      <div className="en-m-foto en-m-vacio-foto">
        <Img img={ENSO.tinta} sizes={sizes} />
        <span lang="ja" className="en-kanji" aria-hidden="true">
          {kanjiCapitulo(d.category)}
        </span>
        {locale !== 'ja' && <span className="en-m-camino">{t('carta.fotoEnCamino')}</span>}
      </div>
    );
  };

  const tarjetas = (platos: MenuItem[]) => (
    <ul className="en-m-platos">
      {platos.map((d) => (
        <li key={d.id} className="en-m-plato">
          {foto(d)}
          <div className="en-m-txt">
            {nuevo(d)}
            <h3 className="en-disp en-m-n">{nombreBoton(d)}</h3>
            {enJapones(d)}
            <p className="en-m-d">{descripcion(d)}</p>
            {preciosPorOpcion(d)}
            <div className="en-m-pie-plato">
              {precio(d)}
              {accion(d)}
            </div>
          </div>
        </li>
      ))}
    </ul>
  );

  const filas = (platos: MenuItem[]) => (
    <ul className="en-m-filas">
      {platos.map((d) => (
        <li key={d.id} className="en-m-fila">
          <div className="en-m-f-txt">
            {nuevo(d)}
            <h3 className="en-disp en-m-f-n">
              {nombreBoton(d)}
              {enJapones(d)}
            </h3>
            <p className="en-m-d">{descripcion(d)}</p>
            {preciosPorOpcion(d)}
          </div>
          <div className="en-m-f-pie">
            {precio(d)}
            {accion(d)}
          </div>
        </li>
      ))}
    </ul>
  );

  const grupo = (titulo: string, ja?: string) => (
    <p className="en-m-grupo">
      <span className="en-ceja en-ceja-info">{titulo}</span>
      {ja && locale !== 'ja' && (
        <span lang="ja" className="en-kanji en-m-k">
          {ja}
        </span>
      )}
    </p>
  );

  const lista = (id: DishCategory, platos: MenuItem[]) => {
    const calientes = platos.filter((d) => BEBIDAS_CALIENTES.includes(d.id));
    const personas = [...new Set(platos.map((d) => d.serves || 0))].sort((a, b) => a - b);
    return (
      <div className="en-m-lista">
        <div className="en-m-arte" aria-hidden="true">
          <span className="en-m-disco" />
          {id === 'sharing' && (
            <>
              <Img img={RECORTES.bao} sizes="300px" className="en-m-bao" />
              <Img img={RECORTES.alitas} sizes="200px" className="en-m-alitas" />
            </>
          )}
          {id === 'sushi' && <Img img={RECORTES.maki} sizes="370px" className="en-m-maki" />}
          {id === 'desserts' && <Img img={RECORTES.mochis} sizes="300px" className="en-m-mochis" />}
        </div>
        <div>
          {id === 'sharing' ? (
            personas.map((n) => (
              <React.Fragment key={n}>
                {n > 0 && grupo(t('menu.serves', { n }), KANJI_PERSONAS[n])}
                {filas(platos.filter((d) => (d.serves || 0) === n))}
              </React.Fragment>
            ))
          ) : (
            <>
              {calientes.length < platos.length && filas(platos.filter((d) => !calientes.includes(d)))}
              {calientes.length > 0 && (
                <>
                  {grupo(t('carta.calientes'), KANJI_CALIENTES)}
                  {filas(calientes)}
                </>
              )}
            </>
          )}
        </div>
      </div>
    );
  };

  const bebidas = (platos: MenuItem[]) => {
    const mitad = Math.ceil(platos.length / 2);
    return (
      <div className="en-m-beb">
        <div className="en-m-beb-foto" aria-hidden="true">
          <Img img={RECORTES.bebidas} sizes="(min-width: 600px) 520px, 90vw" />
        </div>
        {[platos.slice(0, mitad), platos.slice(mitad)].map(
          (columna, i) =>
            columna.length > 0 && (
              <ul key={i} className="en-m-filas">
                {columna.map((d) => (
                  <li key={d.id} className="en-m-bebida">
                    <div className="en-m-b-txt">
                      <h3 className="en-disp en-m-b-n">{nombreBoton(d)}</h3>
                      {conOpciones(d) && <p className="en-m-b-nota">{opcionesEnLinea(d, locale)}</p>}
                    </div>
                    <span className="en-m-puntos" aria-hidden="true" />
                    {precio(d)}
                    {accion(d, true)}
                  </li>
                ))}
              </ul>
            )
        )}
      </div>
    );
  };

  const maps = activeBranch.mapsUrl || 'https://maps.app.goo.gl/oWPBRTTv9H7WweCMA';
  const cuentaHref = session?.kind === 'staff' ? '/admin/dashboard' : session ? '/account' : '/account/login';
  // The heat levels are the ones the server offers for the ramen.
  const picantes = (dishes.find((d) => d.category === 'ramen' && d.modifierGroups?.some((g) => g.id === 'spice'))?.modifiers || []).filter((m) => m.group === 'spice');

  return (
    <div className="enso en-washi en-menu">
      <header className="en-m-cab">
        <Link href="/" aria-label={`Kaonashi, ${t('nav.home')}`} className="en-logo" translate="no">
          KAONASHI
        </Link>
        <div className="en-m-cab-der">
          <Link href={cuentaHref} className="en-nav-link en-m-solo-ancho">
            {t('carta.miCuenta')}
          </Link>
          <label className="sr-only" htmlFor="carta-idioma">
            {t('nav.language')}
          </label>
          <select id="carta-idioma" value={locale} onChange={(e) => setLocale(e.target.value as Locale)} className="en-idioma">
            {IDIOMAS.map((i) => (
              <option key={i.value} value={i.value} lang={i.lang}>
                {i.label}
              </option>
            ))}
          </select>
          {!cerrada && (
            <button type="button" onClick={abrirPedido} aria-haspopup="dialog" className="en-btn en-btn-tinta">
              {t('cart.title')}
              {cartTotalCount > 0 && ` · ${cartTotalCount}`}
            </button>
          )}
        </div>
      </header>

      {capitulos.length > 0 && (
        <nav ref={navRef} aria-label={t('portada.mesaLabel')} className="en-m-nav">
          <ul>
            {capitulos.map((c) => (
              <li key={c.id}>
                <a href={`#${idCapitulo(c.id)}`} aria-current={activo === idCapitulo(c.id) ? 'true' : undefined}>
                  <span lang="ja" className="en-kanji" aria-hidden="true">
                    {kanjiCapitulo(c.id)}
                  </span>
                  {t(`portada.cap_${c.id}`)}
                </a>
              </li>
            ))}
          </ul>
        </nav>
      )}

      <div className="en-m-cont">
        <div className="en-m-intro">
          <span className="en-ceja">{t('carta.ceja')}</span>
          <h1 className="en-disp en-m-h1">{t('portada.cartaTitulo')}</h1>
          <p>{t('carta.intro')}</p>
          {cerrada && (
            <div role="status" className="en-m-descansa">
              <p className="en-disp">{t('cocina.restingTitle')}</p>
              <p>{t('cocina.restingBody')}</p>
              {status?.kitchenNote && <p>{status.kitchenNote}</p>}
              <a href={maps} target="_blank" rel="noopener" className="en-btn">
                {t('home.rhythmCta')}
                <span className="sr-only"> {t('portada.nuevaPestana')}</span>
              </a>
            </div>
          )}
          {estado === 'listo' && (
            <details className="en-m-filtros">
              <summary>
                {t('carta.buscar')}
                {filtros > 0 && ` (${filtros})`}
              </summary>
              <div className="en-m-panel">
                <div>
                  <label htmlFor="carta-buscar">{t('menu.searchLabel')}</label>
                  <input
                    id="carta-buscar"
                    name="buscar"
                    type="search"
                    autoComplete="off"
                    spellCheck={false}
                    value={busqueda}
                    onChange={(e) => setBusqueda(e.target.value)}
                    placeholder={t('menu.searchPlaceholder')}
                    className="en-m-campo"
                  />
                </div>
                {alergenos.length > 0 && (
                  <fieldset>
                    <legend>{t('menu.allergens')}</legend>
                    <div className="en-m-ops">
                      {alergenos.map((a) => {
                        const on = excluidos.includes(a);
                        return (
                          <button key={a} type="button" aria-pressed={on} onClick={() => setExcluidos((p) => (on ? p.filter((x) => x !== a) : [...p, a]))} className="en-m-op">
                            {on && <X size={16} aria-hidden="true" />}
                            {t(`allergen.${a}`)}
                          </button>
                        );
                      })}
                    </div>
                    <p className="mt-3!">{t('menu.allergensNote')}</p>
                  </fieldset>
                )}
              </div>
            </details>
          )}
        </div>

        {estado === 'cargando' && <div className="min-h-screen" aria-busy="true" />}
        {estado === 'error' && (
          <p role="alert" className="en-m-vacio">
            {t('errors.networkError')}
          </p>
        )}
        {estado === 'listo' && capitulos.length === 0 && (
          <p role="status" className="en-m-vacio">
            {t('menu.noResults')}
          </p>
        )}

        {capitulos.map((c) => (
          <section key={c.id} id={idCapitulo(c.id)} aria-labelledby={`${idCapitulo(c.id)}-t`} className="en-m-cap">
            <header className="en-m-cap-cab">
              <span lang="ja" className="en-sello" aria-hidden="true">
                {kanjiCapitulo(c.id)}
              </span>
              <div>
                <span className="en-ceja">{t('portada.capitulo', { n: numCapitulo(c.n, locale) })}</span>
                <h2 id={`${idCapitulo(c.id)}-t`} className="en-disp en-m-cap-n">
                  {t(`portada.cap_${c.id}`)}
                </h2>
              </div>
              <p className="en-m-cap-d">{t(`carta.linea_${c.id}`)}</p>
              {c.id === 'ramen' && picantes.length > 0 && (
                <div className="en-m-picante">
                  <span className="en-ceja en-ceja-info">{t('carta.picante')}</span>
                  <ul>
                    {picantes.map((p, i) => (
                      <li key={p.id}>
                        {Array.from({ length: i + 1 }, (_, k) => (
                          <i key={k} aria-hidden="true" />
                        ))}
                        {p.name.toLowerCase()}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </header>
            {CON_FOTO.includes(c.id) ? tarjetas(c.platos) : c.id === 'drinks' ? bebidas(c.platos) : lista(c.id, c.platos)}
          </section>
        ))}
      </div>

      {hayBarra && (
        <div className="en-m-barra">
          <p>
            {t(cartTotalCount === 1 ? 'carta.plato' : 'carta.platos', { n: cartTotalCount })} · <Price linterna amountMinor={pricing.totalMinor} />
          </p>
          <button type="button" onClick={abrirPedido} aria-haspopup="dialog" className="en-btn en-btn-lleno">
            {t('carta.verPedido')}
          </button>
        </div>
      )}

      <p aria-live="polite" className="sr-only">
        {aviso}
      </p>

      {ficha && (
        <div className="en-m-velo" onClick={cerrarFicha}>
          <div ref={hojaRef} role="dialog" aria-modal="true" aria-labelledby="ficha-titulo" onClick={(e) => e.stopPropagation()} className="en-m-hoja">
            <div className="en-m-hoja-cuerpo">
              <div className="en-m-hoja-cab">
                <div className="min-w-0">
                  <h2 id="ficha-titulo" className="en-disp en-minus">
                    {nombre(ficha)}
                  </h2>
                  {enJapones(ficha)}
                </div>
                <button type="button" onClick={cerrarFicha} aria-label={t('menu.close')} className="en-btn en-btn-icono">
                  <X size={20} strokeWidth={1.5} aria-hidden="true" />
                </button>
              </div>
              {recorteDe(ficha.id) && <Img img={recorteDe(ficha.id)!} sizes="380px" className="en-m-hoja-foto" />}
              {descripcion(ficha) && <p>{descripcion(ficha)}</p>}
              {ficha.ghibli && (
                <p className="en-m-hoja-nota">
                  {t('menu.inspiredBy')}: <em>{ficha.ghibli[locale] || ficha.ghibli.es}</em>
                </p>
              )}

              {(ficha.modifierGroups || []).map((g) => (
                <fieldset key={g.id}>
                  <legend>
                    {g.label[locale] || g.label.es} <span>· {g.max > 1 ? t('menu.upTo', { n: g.max }) : t('menu.required')}</span>
                  </legend>
                  <div className="en-m-ops">
                    {(ficha.modifiers || [])
                      .filter((m) => m.group === g.id)
                      .map((o) => {
                        const on = choices.includes(o.id);
                        const agotada = !!ficha.soldOutModifiers?.includes(o.id);
                        return (
                          <label key={o.id} className="en-m-op">
                            <input
                              type={g.max === 1 ? 'radio' : 'checkbox'}
                              name={`opcion-${g.id}`}
                              value={o.id}
                              checked={on}
                              disabled={agotada}
                              onChange={() => toggleChoice(ficha, o.id)}
                              className="sr-only"
                            />
                            {on && <Check size={16} aria-hidden="true" />}
                            {agotada ? <s>{o.name}</s> : o.name}
                            {agotada && ` · ${t('menu.soldOutToday')}`}
                            {!agotada && o.priceMinor > 0 && (
                              <span>
                                +<Price linterna amountMinor={o.priceMinor} />
                              </span>
                            )}
                          </label>
                        );
                      })}
                  </div>
                </fieldset>
              ))}

              {ficha.ingredients.length > 0 && (
                <div>
                  <h3>{t('menu.ingredients')}</h3>
                  <p className="en-m-hoja-nota">{ficha.ingredients.join(' · ')}</p>
                </div>
              )}
              {ficha.allergens.length > 0 && (
                <div>
                  <h3>{t('menu.allergensTitle')}</h3>
                  <p className="en-m-hoja-nota">{ficha.allergens.map((a) => t(`allergen.${a}`)).join(' · ')}</p>
                  <p className="en-m-hoja-nota">{t('menu.allergensNote')}</p>
                </div>
              )}
            </div>

            <div className="en-m-hoja-pie">
              <Price linterna amountMinor={precioFicha} className="en-m-precio" />
              {!ficha.available ? (
                <span className="en-m-agotado">{t('menu.soldOut')}</span>
              ) : cerrada ? (
                <span className="en-m-agotado">{t('cocina.restingTitle')}</span>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    agregar(ficha, elegidas);
                    cerrarFicha();
                  }}
                  className="en-btn en-btn-tinta"
                >
                  {t('menu.addToCart')}
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
