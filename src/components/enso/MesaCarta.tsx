import React, { useState } from 'react';
import { Link } from 'wouter';
import { useApp } from '../../context/AppContext';
import { kanjiCapitulo } from '../carta-viva/ui';
import { ENSO, RECORTES, srcSet, type Imagen } from '../../lib/imagenesCarta';
import type { DishCategory, MenuItem } from '../../lib/types';

/**
 * «nuestra carta» (DESIGN.md, Ensō; prototype docs/referencias/carta-viva): a round tray with the seven
 * chapters around it. Choosing one turns the tray, by the shortest way, until that dish sits at the top by
 * the vermilion mark; the centre shows its kanji and repaints the ensō; the panel stamps the seal and lists
 * three dishes with their price and a button to the chapter in /menu.
 *
 * The seven dishes are native radios (one tab stop, arrow keys move). Motion is CSS in styles/enso.css:
 * the tray turns with the registered --en-giro (it only feeds transforms) and is still under reduced motion.
 */

const CAPITULOS: { id: DishCategory; foto: keyof typeof RECORTES; ensoGiro: number }[] = [
  { id: 'starters', foto: 'gyozas', ensoGiro: 20 },
  { id: 'sharing', foto: 'bao', ensoGiro: -35 },
  { id: 'sushi', foto: 'maki', ensoGiro: 60 },
  { id: 'ramen', foto: 'kodama', ensoGiro: 5 },
  { id: 'specials', foto: 'arroz', ensoGiro: -70 },
  { id: 'desserts', foto: 'mochis', ensoGiro: 40 },
  { id: 'drinks', foto: 'bebidas', ensoGiro: -15 },
];
const PASO = 360 / CAPITULOS.length;
/** Opens on ramen, as the prototype. */
const INICIAL = CAPITULOS.findIndex((c) => c.id === 'ramen');

/** The three dishes each panel shows, as the prototype picks them. Missing ones fall back to the chapter's first dishes. */
const ELEGIDOS: Record<string, string[]> = {
  starters: ['dish_gyozas_nausicaa', 'dish_rabas_fujimoto', 'dish_alitas_howl'],
  sharing: ['combo_sushi_gyozas', 'combo_totoro_alitas', 'combo_banquete_porco'],
  sushi: ['dish_calcifer_maki', 'dish_nabo_maki', 'dish_haku_maki'],
  ramen: ['ramen_kodama', 'ramen_kaonashi', 'ramen_porco_pagot'],
  specials: ['dish_arroz_porco_rosso', 'dish_totoro_bao', 'dish_kimchi'],
  desserts: ['dish_mochis', 'drink_jarrita', 'retail_cafe_kaonashi'],
  drinks: ['drink_limonada', 'drink_soda_arrietty', 'drink_jugo_agua'],
};

const Img: React.FC<{ img: Imagen; sizes: string; className?: string; style?: React.CSSProperties }> = ({ img, sizes, className, style }) => (
  <img src={img.src} srcSet={srcSet(img)} sizes={sizes} width={img.w} height={img.h} alt="" loading="lazy" decoding="async" className={className} style={style} />
);

const dos = (n: number) => String(n).padStart(2, '0');
/** «capítulo 04» in Spanish and English; Japanese writes the chapter without the leading zero (第4章). */
export const numCapitulo = (n: number, locale: string) => (locale === 'ja' ? String(n) : dos(n));

export const MesaCarta: React.FC<{
  platos: MenuItem[];
  /** The home page's price (with «desde» when a dish has paid variants). */
  precio: (d: MenuItem, clase: string) => React.ReactNode;
}> = ({ platos, precio }) => {
  const { t, locale } = useApp();
  const [sel, setSel] = useState(INICIAL);
  const [giro, setGiro] = useState(-INICIAL * PASO);

  const elegir = (i: number) => {
    setSel(i);
    // Turn by the shortest way: the difference to the target, folded into (-180°, 180°].
    setGiro((g) => g + ((((-i * PASO - g) % 360) + 540) % 360) - 180);
  };

  const cap = CAPITULOS[sel];
  const nombreCap = (id: string) => t(`portada.cap_${id}`);
  const nombre = (d: MenuItem) => d.names[locale] || d.names.es;
  const delCapitulo = platos.filter((p) => p.category === cap.id);
  const elegidos = ELEGIDOS[cap.id].map((id) => delCapitulo.find((p) => p.id === id)).filter((d): d is MenuItem => !!d);
  const lista = (elegidos.length ? elegidos : delCapitulo).slice(0, 3);
  const mochis = cap.id === 'desserts' ? delCapitulo.find((p) => p.id === 'dish_mochis') : undefined;
  const rellenos = (mochis?.modifiers || []).filter((m) => m.group === 'filling').map((m) => m.name.charAt(0).toLowerCase() + m.name.slice(1));
  const nota = (d: MenuItem) => (d.serves ? t('menu.serves', { n: d.serves }).toLowerCase() : d.isNew ? t('portada.nuevo') : '');

  return (
    <>
      <div className="en-mesa" style={{ '--en-giro': `${giro}deg` } as React.CSSProperties}>
        <div className="en-bandeja" role="radiogroup" aria-label={t('portada.mesaLabel')}>
          <span className="en-b-fondo" aria-hidden="true" />
          <span className="en-b-marcas" aria-hidden="true" />
          <span className="en-b-frente" aria-hidden="true" />
          <div className="en-b-centro" aria-hidden="true">
            {/* Keyed by chapter: remounting replays the brush and the fade on every change. */}
            <Img key={`enso-${sel}`} img={ENSO.tinta} sizes="(min-width: 900px) 300px, 46vw" className="en-b-enso" style={{ rotate: `${cap.ensoGiro}deg` }} />
            <div key={`centro-${sel}`} className="en-c-i">
              <span lang="ja" className="en-kanji en-c-k">
                {kanjiCapitulo(cap.id)}
              </span>
              <span className="en-disp en-c-n">{nombreCap(cap.id)}</span>
              <span className="en-ceja en-c-num">{t('portada.capituloDe', { n: dos(sel + 1), total: dos(CAPITULOS.length) })}</span>
            </div>
          </div>
          {CAPITULOS.map((c, i) => (
            <label key={c.id} className="en-pl" data-on={i === sel ? '' : undefined} style={{ '--ang': `${i * PASO}deg` } as React.CSSProperties}>
              <input type="radio" name="capitulo-mesa" className="sr-only" checked={i === sel} onChange={() => elegir(i)} />
              <span className="sr-only">
                {dos(i + 1)} {nombreCap(c.id)}
              </span>
              <Img img={RECORTES[c.foto]} sizes="(min-width: 900px) 140px, 22vw" />
            </label>
          ))}
        </div>

        <div className="en-panel" aria-live="polite">
          <article key={`panel-${sel}`} className="en-det">
            <div className="en-det-cab">
              <span lang="ja" className="en-sello" aria-hidden="true">
                {kanjiCapitulo(cap.id)}
              </span>
              <div>
                <span className="en-ceja">{t('portada.capitulo', { n: numCapitulo(sel + 1, locale) })}</span>
                <h3 className="en-disp en-det-n">{nombreCap(cap.id)}</h3>
              </div>
            </div>
            <p>{t(`portada.linea_${cap.id}`)}</p>
            {lista.length > 0 && (
              <ul className="en-lista">
                {lista.map((d) => (
                  <li key={d.id} className="en-fila">
                    <span className="en-nom en-minus">
                      {nombre(d)}
                      {nota(d) && <i>{nota(d)}</i>}
                    </span>
                    <span className="en-puntos" aria-hidden="true" />
                    {precio(d, 'en-val')}
                  </li>
                ))}
              </ul>
            )}
            {rellenos.length > 0 && (
              <p className="en-det-nota">{t('portada.rellenos', { lista: new Intl.ListFormat(locale, { type: 'disjunction' }).format(rellenos) })}</p>
            )}
            {delCapitulo.length > 0 && (
              <Link href={`/menu?cat=${cap.id}`} className="en-btn en-det-btn">
                {t(`portada.ver_${cap.id}`, { n: delCapitulo.length })} <span aria-hidden="true">→</span>
              </Link>
            )}
          </article>
        </div>
      </div>
      {platos.length > 0 && (
        <Link href="/menu" className="en-todo-link">
          {t('portada.verTodaLinea', { n: platos.length })} <span aria-hidden="true">→</span>
        </Link>
      )}
    </>
  );
};
