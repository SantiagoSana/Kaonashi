import React from 'react';
import { Link } from 'wouter';
import { AnimatePresence, LazyMotion, domAnimation, m, useReducedMotion } from 'motion/react';
import { ArrowLeft, ArrowRight, Check, Plus, RotateCcw, Share2 } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { useCocina } from '../SitioCliente';
import { Price } from '../Price';
import { MenuItem } from '../../lib/types';
import { resolveModifiers } from '../../lib/modifiers';
import { getTranslation } from '../../lib/i18n';
import { PREGUNTAS, QUIZ_JA_REVISADO, MOCHIS_ID, kanjiDeCategoria, resultadoDe, type Antojo, type Dia, type Personas } from '../../lib/quiz';
import { recorteDe } from '../../lib/imagenesCarta';
import { crearImagenQuiz, compartirImagen } from '../../lib/imagenQuiz';
import { botonBorde, botonTinta, enlaceCV, etiquetaCV, COLOR_CAPITULO, kanjiCapitulo, PlatoRecortado } from './ui';
import { HojaCombinada, type EntradaHoja } from './HojaCombinada';

/**
 * "Eres lo que comes": three questions, one real dish (or a table of them) from the menu.
 *
 * Question flow adapted from "Poll Survey" by infiniterraetincelle (PrequelUI Animate, MIT, see
 * docs/CREDITOS.md): radio cards with roving focus and arrow keys, an announcement for screen readers,
 * a progress bar and a short slide between questions. Carta viva look: paper, ink, cut-out dish on light wood.
 */

// Strong ease-out (DESIGN.md, Movimiento): enter 250ms, leave 180ms. Reduced motion: opacity only.
const SALIDA: [number, number, number, number] = [0.23, 1, 0.32, 1];

type Respuestas = Partial<Record<'q1' | 'q2' | 'q3', string>>;

export const QuizEresLoQueComes: React.FC<{ encabezado?: boolean }> = ({ encabezado = true }) => {
  const { locale, addToCart } = useApp();
  const status = useCocina();
  const cerrada = status?.kitchenOpen === false;
  const reducido = useReducedMotion() ?? false;

  // Japanese stays hidden until reviewed (src/lib/quiz.ts): the quiz speaks English instead.
  const idioma = locale === 'ja' && !QUIZ_JA_REVISADO ? 'en' : locale;
  const tq = React.useCallback((k: string, v?: Record<string, string | number>) => getTranslation(idioma, `quiz.${k}`, v), [idioma]);
  const nombre = (d: MenuItem) => d.names[idioma] || d.names.es;

  const [paso, setPaso] = React.useState(0);
  const [direccion, setDireccion] = React.useState(1);
  const [respuestas, setRespuestas] = React.useState<Respuestas>({});
  const [terminado, setTerminado] = React.useState(false);
  const [anuncio, setAnuncio] = React.useState('');
  const [menu, setMenu] = React.useState<MenuItem[]>([]);
  const [hojaAbierta, setHojaAbierta] = React.useState<EntradaHoja[] | null>(null);
  const [compartiendo, setCompartiendo] = React.useState(false);
  const [aviso, setAviso] = React.useState('');
  const opcionesRef = React.useRef(new Map<string, HTMLButtonElement>());

  React.useEffect(() => {
    fetch('/api/menu')
      .then((r) => r.json())
      .then((d) => setMenu(d.items || []))
      .catch(() => {});
  }, []);

  const pregunta = PREGUNTAS[paso];
  const elegida = respuestas[pregunta.id];
  const progreso = terminado ? 100 : Math.round((Object.keys(respuestas).length / PREGUNTAS.length) * 100);

  // Focus follows the flow, so keyboard and screen-reader users stay with the question. The new
  // heading only mounts after the old step has left, so the focus happens in its ref callback.
  const enfocar = React.useRef(false);
  const alMontar = React.useCallback((el: HTMLHeadingElement | null) => {
    if (el && enfocar.current) {
      enfocar.current = false;
      el.focus();
    }
  }, []);

  const elegir = (id: string) => {
    setRespuestas((r) => ({ ...r, [pregunta.id]: id }));
    setAnuncio(tq('elegido', { opcion: tq(`${pregunta.id}_${id}`) }));
  };

  const teclas = (e: React.KeyboardEvent<HTMLButtonElement>, actual: string) => {
    if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) return;
    e.preventDefault();
    const ops = pregunta.opciones as readonly string[];
    const i = ops.indexOf(actual);
    const sig = ops[(i + (e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 1) + ops.length) % ops.length];
    elegir(sig);
    opcionesRef.current.get(sig)?.focus();
  };

  const siguiente = () => {
    if (!elegida) return;
    enfocar.current = true;
    if (paso === PREGUNTAS.length - 1) {
      setTerminado(true);
      setAnuncio(tq('resultadoListo'));
      return;
    }
    setDireccion(1);
    setPaso(paso + 1);
    setAnuncio(tq('preguntaN', { n: paso + 2 }));
  };

  const atras = () => {
    if (paso === 0) return;
    enfocar.current = true;
    setDireccion(-1);
    setPaso(paso - 1);
    setAnuncio(tq('preguntaN', { n: paso }));
  };

  const reiniciar = () => {
    enfocar.current = true;
    setTerminado(false);
    setPaso(0);
    setDireccion(-1);
    setRespuestas({});
    setAviso('');
  };

  // ----- Result -----
  const resultado = terminado ? resultadoDe(respuestas.q1 as Personas, respuestas.q2 as Antojo, respuestas.q3 as Dia) : null;
  const porId = React.useMemo(() => new Map(menu.map((d) => [d.id, d])), [menu]);
  const entradas: EntradaHoja[] = (resultado?.platos || [])
    .map((p) => ({ dish: porId.get(p.id)!, qty: p.qty, mods: p.mods }))
    .filter((e) => e.dish);
  const mochis = porId.get(MOCHIS_ID);

  const precioDe = (e: EntradaHoja) => (e.dish.price + resolveModifiers(e.dish, e.mods || []).reduce((a, x) => a + x.priceMinor, 0)) * e.qty;
  const total = entradas.reduce((s, e) => s + precioDe(e), 0);
  // "from" when a dish still has a paid option the guest can pick (tempura, beef…).
  const desde = entradas.some((e) => (e.dish.modifiers || []).some((x) => x.priceMinor > 0 && !(e.mods || []).includes(x.id)));
  const alergenos = [...new Set(entradas.flatMap((e) => e.dish.allergens))];
  const nombreResultado = entradas.map((e) => `${e.qty > 1 ? `${e.qty} × ` : ''}${nombre(e.dish)}`).join(' + ');
  const principal = entradas[0]?.dish;
  // Up to three cut-outs side by side for a table of dishes.
  const conRecorte = entradas.filter((e) => recorteDe(e.dish.id)).slice(0, 3);
  const disponibles = entradas.filter((e) => e.dish.available);

  const agregarResultado = (lista: EntradaHoja[]) => {
    const validas = lista.filter((e) => e.dish.available);
    if (!validas.length) return;
    if (validas.some((e) => e.dish.modifierGroups?.length)) return setHojaAbierta(lista);
    for (const e of validas) addToCart(e.dish, e.qty, resolveModifiers(e.dish, e.mods || []));
    setAviso(tq('agregado'));
  };

  const compartir = async () => {
    if (!resultado) return;
    setCompartiendo(true);
    setAviso('');
    try {
      const url = `${window.location.origin}/eres-lo-que-comes`;
      const blob = await crearImagenQuiz({
        nombre: nombreResultado,
        frase: tq(resultado.id),
        kanji: kanjiDeCategoria(principal?.category),
        recortes: conRecorte.map((e) => recorteDe(e.dish.id)!.src),
        marca: tq('titulo'),
        url,
      });
      const r = await compartirImagen(blob, `${tq('compartirTexto', { name: nombreResultado })} ${url}`);
      if (r === 'descargada') setAviso(tq('descargada'));
    } catch {
      setAviso(tq('compartirError'));
    } finally {
      setCompartiendo(false);
    }
  };

  // On its own page the title is the page's h1, so the quiz headings move one level down.
  const Pregunta = encabezado ? 'h3' : 'h2';
  const Sub = encabezado ? 'h4' : 'h3';

  const entra = { duration: reducido ? 0.15 : 0.25, ease: SALIDA };
  const sale = { duration: reducido ? 0.1 : 0.18, ease: SALIDA };

  return (
    <LazyMotion features={domAnimation} strict>
      <div className="space-y-8 font-carta text-tinta">
        {encabezado && (
          <div className="space-y-3">
            <h2 id="quiz-titulo" className="font-light text-titulo text-balance">
              {tq('titulo')}
            </h2>
            <p className="text-lectura-grande max-w-[52ch]">{tq('intro')}</p>
          </div>
        )}
        {locale === 'ja' && !QUIZ_JA_REVISADO && (
          <p className="text-etiqueta font-semibold" lang="en">
            {tq('jaNota')}
          </p>
        )}

        <div className="space-y-8" lang={idioma}>
          <div className="space-y-3">
            <p className="text-etiqueta font-semibold">{terminado ? tq('resultado') : tq('pregunta', { n: paso + 1 })}</p>
            <div role="progressbar" aria-label={tq('progreso')} aria-valuemin={0} aria-valuemax={100} aria-valuenow={progreso} className="h-1 rounded-full bg-madera-clara overflow-clip">
              <m.div className="h-full rounded-full bg-tinta origin-left" initial={false} animate={{ scaleX: progreso / 100 }} transition={entra} />
            </div>
          </div>

          <AnimatePresence mode="wait" initial={false}>
            {!terminado ? (
              <m.div
                key={pregunta.id}
                initial={reducido ? { opacity: 0 } : { opacity: 0, x: direccion * 16 }}
                animate={{ opacity: 1, x: 0 }}
                exit={reducido ? { opacity: 0, transition: sale } : { opacity: 0, x: direccion * -16, transition: sale }}
                transition={entra}
                className="space-y-6"
              >
                <Pregunta ref={alMontar} tabIndex={-1} id={`quiz-${pregunta.id}`} className="font-light text-pregunta text-balance outline-none">
                  {tq(pregunta.id)}
                </Pregunta>
                <div role="radiogroup" aria-labelledby={`quiz-${pregunta.id}`} className="grid gap-3">
                  {pregunta.opciones.map((op, i) => {
                    const on = elegida === op;
                    return (
                      <button
                        key={op}
                        ref={(el) => {
                          if (el) opcionesRef.current.set(op, el);
                          else opcionesRef.current.delete(op);
                        }}
                        type="button"
                        role="radio"
                        aria-checked={on}
                        tabIndex={on || (!elegida && i === 0) ? 0 : -1}
                        onClick={() => elegir(op)}
                        onKeyDown={(e) => teclas(e, op)}
                        className={`touch-manipulation flex items-center justify-between gap-4 min-h-16 px-6 rounded-tarjeta text-left text-lectura-grande foco-carta motion-safe:transition-[transform,background-color,color] motion-safe:duration-160 motion-safe:ease-(--ease-toque) motion-safe:active:scale-[0.98] ${
                          on ? 'bg-tinta text-papel' : 'bg-madera-clara [@media(hover:hover)]:hover:bg-niebla'
                        }`}
                      >
                        {tq(`${pregunta.id}_${op}`)}
                        <span
                          aria-hidden="true"
                          className={`size-7 shrink-0 rounded-full flex items-center justify-center ${on ? 'bg-papel text-tinta' : 'border border-trazo'}`}
                        >
                          {on && <Check size={16} strokeWidth={2.5} />}
                        </span>
                      </button>
                    );
                  })}
                </div>

                <div className="flex items-center justify-between gap-3 pt-2">
                  <button type="button" onClick={atras} disabled={paso === 0} className={`${botonBorde} ${paso === 0 ? 'invisible' : ''}`}>
                    <ArrowLeft size={18} aria-hidden="true" /> {tq('atras')}
                  </button>
                  <button type="button" onClick={siguiente} disabled={!elegida} className={botonTinta}>
                    {paso === PREGUNTAS.length - 1 ? tq('verPlato') : tq('siguiente')} <ArrowRight size={20} aria-hidden="true" />
                  </button>
                </div>
              </m.div>
            ) : (
              <m.div
                key="resultado"
                initial={reducido ? { opacity: 0 } : { opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, transition: sale }}
                transition={{ ...entra, duration: reducido ? 0.15 : 0.3 }}
                className="space-y-8"
              >
                {/* The dish on light wood: its cut-out(s), or its chapter kanji while it has no photo yet. */}
                {principal && (
                  <div className="relative rounded-bloque bg-madera-clara px-6 py-10 flex items-center justify-center gap-4 min-h-64 overflow-clip">
                    <span
                      lang="ja"
                      aria-hidden="true"
                      className={`absolute right-4 top-2 font-kanji font-bold text-[clamp(4.5rem,16vw,8rem)] leading-none opacity-20 ${COLOR_CAPITULO[principal.category] || 'text-tinta'}`}
                    >
                      {kanjiCapitulo(principal.category)}
                    </span>
                    {conRecorte.length ? (
                      conRecorte.map((e, i) => (
                        <PlatoRecortado
                          key={e.dish.id}
                          dish={e.dish}
                          alt={nombre(e.dish)}
                          prioridad
                          sizes={conRecorte.length > 1 ? '(min-width: 40rem) 200px, 30vw' : '(min-width: 40rem) 380px, 75vw'}
                          className={`relative ${conRecorte.length > 1 ? 'w-[30%] max-w-52' : 'w-[78%] max-w-96'} ${i === 1 ? 'mt-8' : ''}`}
                        />
                      ))
                    ) : (
                      <PlatoRecortado dish={principal} alt="" sizes="1px" className="relative" />
                    )}
                  </div>
                )}

                <div className="space-y-3">
                  <Pregunta ref={alMontar} tabIndex={-1} className="font-light text-titulo-plato nombre-plato text-balance outline-none">
                    {nombreResultado || '…'}
                  </Pregunta>
                  {resultado && <p className="text-lectura-grande text-pretty max-w-[44ch]">{tq(resultado.id)}</p>}
                </div>

                {entradas.length > 0 && (
                  <p className="text-precio font-semibold">
                    {desde && <span className="text-etiqueta font-semibold">{tq('desde')} </span>}
                    <Price linterna amountMinor={total} />
                  </p>
                )}

                <div className="space-y-3">
                  <Sub className="text-etiqueta font-semibold">{tq('alergenos')}</Sub>
                  {alergenos.length ? (
                    <ul className="flex flex-wrap gap-2">
                      {alergenos.map((a) => (
                        <li key={a} className={etiquetaCV}>
                          {getTranslation(idioma, `allergen.${a}`)}
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p>{tq('sinAlergenos')}</p>
                  )}
                  <ul className="flex flex-wrap gap-x-5">
                    {entradas.map((e) => (
                      <li key={e.dish.id}>
                        <Link href={`/menu?plato=${e.dish.id}`} aria-label={tq('verFichaDe', { name: nombre(e.dish) })} className={`${enlaceCV} inline-flex items-center min-h-12`}>
                          {entradas.length > 1 ? <span className="nombre-plato">{nombre(e.dish)}</span> : tq('verFicha')}
                        </Link>
                      </li>
                    ))}
                  </ul>
                </div>

                {cerrada ? (
                  <p className="font-semibold">{tq('cerrada')}</p>
                ) : (
                  disponibles.length > 0 && (
                    <button type="button" onClick={() => agregarResultado(entradas)} className={`${botonTinta} w-full sm:w-auto`}>
                      <Plus size={20} aria-hidden="true" /> {entradas.length > 1 || entradas[0]?.qty > 1 ? tq('agregarTodo') : tq('agregar')}
                    </button>
                  )
                )}

                {resultado && (
                  <div className="pt-6 border-t border-niebla space-y-3">
                    <p>{resultado.incluyeMochis ? tq('mochisIncluidos') : tq('mochis')}</p>
                    {!resultado.incluyeMochis && mochis?.available && !cerrada && (
                      <button type="button" onClick={() => agregarResultado([{ dish: mochis, qty: 1 }])} className={botonBorde}>
                        <Plus size={18} aria-hidden="true" /> {tq('agregarMochis')} · <Price linterna amountMinor={mochis.price} />
                      </button>
                    )}
                  </div>
                )}

                <div className="pt-6 border-t border-niebla flex flex-wrap items-center gap-4">
                  <button type="button" onClick={compartir} disabled={compartiendo || !entradas.length} className={botonBorde}>
                    <Share2 size={18} aria-hidden="true" /> {compartiendo ? tq('preparando') : tq('compartir')}
                  </button>
                  <button type="button" onClick={reiniciar} className={`${enlaceCV} inline-flex items-center gap-2 min-h-12`}>
                    <RotateCcw size={16} aria-hidden="true" /> {tq('otraVez')}
                  </button>
                </div>
              </m.div>
            )}
          </AnimatePresence>

          <p className="sr-only" aria-live="polite">
            {anuncio}
          </p>
          <p className="font-semibold empty:hidden" role="status">
            {aviso}
          </p>
        </div>
      </div>

      {hojaAbierta && (
        <HojaCombinada
          entradas={hojaAbierta}
          textos={tq}
          onCerrar={() => setHojaAbierta(null)}
          onAgregado={() => {
            setHojaAbierta(null);
            setAviso(tq('agregado'));
          }}
        />
      )}
    </LazyMotion>
  );
};
