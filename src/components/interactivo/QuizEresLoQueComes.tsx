import React from 'react';
import { Link } from 'wouter';
import { AnimatePresence, LazyMotion, domAnimation, m, useReducedMotion } from 'motion/react';
import { ArrowLeft, ArrowRight, Check, Plus, RotateCcw, Share2 } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { useCocina } from '../SitioCliente';
import { Price } from '../Price';
import { FotoPlato } from '../FotoPlato';
import { MenuItem } from '../../lib/types';
import { resolveModifiers } from '../../lib/modifiers';
import { getTranslation } from '../../lib/i18n';
import { PREGUNTAS, QUIZ_JA_REVISADO, MOCHIS_ID, resultadoDe, type Antojo, type Dia, type Personas } from '../../lib/quiz';
import { crearImagenQuiz, compartirImagen } from '../../lib/imagenQuiz';
import { botonPrincipal, botonSecundario, chip, enlace, hoja } from '../linterna';
import { HojaCombinada, type EntradaHoja } from './HojaCombinada';

/**
 * "Eres lo que comes": three questions, one real dish (or a table of them) from the menu.
 *
 * The question flow follows "Poll Survey" by infiniterraetincelle (PrequelUI Animate,
 * Copyright (c) 2026 Vidhal, MIT, see docs/CREDITOS.md): radio cards with roving focus and arrow keys,
 * an announcement for screen readers, a progress bar and a directional slide between questions.
 * Changed: Linterna styling, slow eased transitions with no spring or bounce on the selection, and
 * the results screen is a card with the real dish, its price from the server, a phrase and "Add".
 */

// Slow and warm (the --ease-calma curve), never a spring.
const CALMA: [number, number, number, number] = [0.22, 0.61, 0.36, 1];

type Respuestas = Partial<Record<'q1' | 'q2' | 'q3', string>>;

export const QuizEresLoQueComes: React.FC<{ encabezado?: boolean }> = ({ encabezado = true }) => {
  const { t, locale, addToCart } = useApp();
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

  // Move focus with the flow, so keyboard and screen-reader users stay with the question. The new
  // heading only mounts after the old step has faded out, so the focus happens in its ref callback.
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
  const conFoto = entradas.find((e) => e.dish.imageUrl)?.dish;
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
        kanji: entradas[0] ? (entradas[0].dish.names.ja || '').split(/[\s・（(]/)[0] : undefined,
        foto: conFoto?.imageUrl,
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

  // On its own page the title is the page's h1, so the quiz headings move up one level.
  const Pregunta = encabezado ? 'h3' : 'h2';
  const Sub = encabezado ? 'h4' : 'h3';

  const transicion = { duration: reducido ? 0 : 0.6, ease: CALMA };

  return (
    <LazyMotion features={domAnimation} strict>
      <div className="space-y-bloque">
        {encabezado && (
          <div className="space-y-2">
            <h2 id="quiz-titulo" className="font-titulo font-semibold text-seccion text-balance">
              {tq('titulo')}
            </h2>
            <p className="max-w-[55ch]">{tq('intro')}</p>
          </div>
        )}
        {locale === 'ja' && !QUIZ_JA_REVISADO && (
          <p className="text-nota" lang="en">
            {tq('jaNota')}
          </p>
        )}

        <div className={`${hoja} shadow-hoja p-5 sm:p-8 space-y-6`} lang={idioma}>
          <div className="space-y-2">
            <div className="flex items-center justify-between text-nota font-bold">
              <span>{terminado ? tq('resultado') : tq('pregunta', { n: paso + 1 })}</span>
            </div>
            <div role="progressbar" aria-label={tq('progreso')} aria-valuemin={0} aria-valuemax={100} aria-valuenow={progreso} className="h-1.5 rounded-pildora bg-divisor overflow-hidden">
              <m.div className="h-full rounded-pildora bg-indicador origin-left" initial={false} animate={{ scaleX: progreso / 100 }} transition={transicion} />
            </div>
          </div>

          <AnimatePresence mode="wait" initial={false}>
            {!terminado ? (
              <m.div
                key={pregunta.id}
                initial={reducido ? { opacity: 0 } : { opacity: 0, x: direccion * 28 }}
                animate={{ opacity: 1, x: 0 }}
                exit={reducido ? { opacity: 0, transition: { duration: 0 } } : { opacity: 0, x: direccion * -28, transition: { duration: 0.3, ease: CALMA } }}
                transition={transicion}
                className="space-y-5"
              >
                <Pregunta ref={alMontar} tabIndex={-1} id={`quiz-${pregunta.id}`} className="font-titulo font-semibold text-seccion text-balance outline-none">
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
                        className={`flex items-center justify-between gap-3 min-h-16 px-5 rounded-hoja text-left text-precio foco-linterna motion-safe:transition-colors duration-(--duracion-media) ${
                          on ? 'border-2 border-indicador bg-superficie-alta font-bold' : 'border border-borde hover:bg-superficie-alta'
                        }`}
                      >
                        {tq(`${pregunta.id}_${op}`)}
                        {/* The mark fades in, it does not pop */}
                        <span
                          aria-hidden="true"
                          className={`size-6 shrink-0 rounded-pildora border flex items-center justify-center motion-safe:transition-opacity duration-(--duracion-media) ${
                            on ? 'border-indicador opacity-100' : 'border-borde opacity-60'
                          }`}
                        >
                          {on && <Check size={16} />}
                        </span>
                      </button>
                    );
                  })}
                </div>

                <div className="flex items-center justify-between gap-3 pt-2">
                  <button type="button" onClick={atras} disabled={paso === 0} className={`${botonSecundario} ${paso === 0 ? 'invisible' : ''}`}>
                    <ArrowLeft size={18} aria-hidden="true" /> {tq('atras')}
                  </button>
                  <button type="button" onClick={siguiente} disabled={!elegida} className={botonPrincipal}>
                    {paso === PREGUNTAS.length - 1 ? tq('verPlato') : tq('siguiente')} <ArrowRight size={20} aria-hidden="true" />
                  </button>
                </div>
              </m.div>
            ) : (
              <m.div
                key="resultado"
                initial={reducido ? { opacity: 0 } : { opacity: 0, y: 16 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, transition: { duration: reducido ? 0 : 0.3 } }}
                transition={{ ...transicion, duration: reducido ? 0 : 0.9 }}
                className="space-y-5"
              >
                {conFoto && entradas.length === 1 && (
                  <div className="relative max-w-sm">
                    <div className="absolute inset-4 rounded-foto shadow-linterna motion-safe:animate-respirar" aria-hidden="true" />
                    <FotoPlato dish={conFoto} forma="ficha" className="relative" />
                  </div>
                )}

                <div className="space-y-2">
                  <Pregunta ref={alMontar} tabIndex={-1} className="font-titulo font-semibold text-seccion text-balance outline-none">
                    {nombreResultado || '…'}
                  </Pregunta>
                  {resultado && <p className="font-titulo font-semibold text-plato text-pretty max-w-[40ch]">{tq(resultado.id)}</p>}
                </div>

                {entradas.length > 0 && (
                  <p className="text-precio font-bold text-acento-texto">
                    {desde && <span className="text-nota font-bold text-texto">{tq('desde')} </span>}
                    <Price linterna amountMinor={total} />
                  </p>
                )}

                <div className="space-y-2">
                  <Sub className="font-bold">{tq('alergenos')}</Sub>
                  {alergenos.length ? (
                    <ul className="flex flex-wrap gap-1.5">
                      {alergenos.map((a) => (
                        <li key={a} className={chip}>
                          {getTranslation(idioma, `allergen.${a}`)}
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-nota">{tq('sinAlergenos')}</p>
                  )}
                  <ul className="flex flex-wrap gap-x-4">
                    {entradas.map((e) => (
                      <li key={e.dish.id}>
                        <Link href={`/menu?plato=${e.dish.id}`} aria-label={tq('verFichaDe', { name: nombre(e.dish) })} className={`${enlace} inline-flex items-center min-h-toque text-nota`}>
                          {entradas.length > 1 ? nombre(e.dish) : tq('verFicha')}
                        </Link>
                      </li>
                    ))}
                  </ul>
                </div>

                {cerrada ? (
                  <p className="font-bold">{tq('cerrada')}</p>
                ) : (
                  disponibles.length > 0 && (
                    <button type="button" onClick={() => agregarResultado(entradas)} className={`${botonPrincipal} w-full sm:w-auto`}>
                      <Plus size={20} aria-hidden="true" /> {entradas.length > 1 || entradas[0]?.qty > 1 ? tq('agregarTodo') : tq('agregar')}
                    </button>
                  )
                )}

                {resultado && (
                  <div className="pt-4 border-t border-divisor space-y-3">
                    <p>{resultado.incluyeMochis ? tq('mochisIncluidos') : tq('mochis')}</p>
                    {!resultado.incluyeMochis && mochis?.available && !cerrada && (
                      <button type="button" onClick={() => agregarResultado([{ dish: mochis, qty: 1 }])} className={botonSecundario}>
                        <Plus size={18} aria-hidden="true" /> {tq('agregarMochis')}
                        <span className="text-acento-texto">
                          · <Price linterna amountMinor={mochis.price} />
                        </span>
                      </button>
                    )}
                  </div>
                )}

                <div className="pt-4 border-t border-divisor flex flex-wrap items-center gap-3">
                  <button type="button" onClick={compartir} disabled={compartiendo || !entradas.length} className={botonSecundario}>
                    <Share2 size={18} aria-hidden="true" /> {compartiendo ? tq('preparando') : tq('compartir')}
                  </button>
                  <button type="button" onClick={reiniciar} className={`${enlace} inline-flex items-center gap-2 min-h-toque`}>
                    <RotateCcw size={16} aria-hidden="true" /> {tq('otraVez')}
                  </button>
                </div>
              </m.div>
            )}
          </AnimatePresence>

          <p className="sr-only" aria-live="polite">
            {anuncio}
          </p>
          <p className="font-bold empty:hidden" role="status">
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
