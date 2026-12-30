import React from 'react';
import { Link } from 'wouter';
import { useApp } from '../../context/AppContext';
import { IDIOMAS } from '../Navigation';
import type { Locale } from '../../lib/types';

/** Header of the payment screens: the brand, the language and the way back to the menu. */
export const CabeceraEnso: React.FC = () => {
  const { t, locale, setLocale } = useApp();
  return (
    <header className="en-m-cab">
      <Link href="/" aria-label={`Kaonashi, ${t('nav.home')}`} className="en-logo" translate="no">
        KAONASHI
      </Link>
      <div className="en-m-cab-der">
        <label className="sr-only" htmlFor="pago-idioma">
          {t('nav.language')}
        </label>
        <select id="pago-idioma" value={locale} onChange={(e) => setLocale(e.target.value as Locale)} className="en-idioma">
          {IDIOMAS.map((i) => (
            <option key={i.value} value={i.value} lang={i.lang}>
              {i.label}
            </option>
          ))}
        </select>
        <Link href="/menu" className="en-btn">
          {t('cart.emptyCta')}
        </Link>
      </div>
    </header>
  );
};
