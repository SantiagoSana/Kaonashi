import React, { useState } from 'react';
import { Link, useLocation } from 'wouter';
import { useApp } from '../context/AppContext';
import { Price } from './Price';
import { useSitio } from './SitioCliente';
import { ShoppingBag, User, Home as HomeIcon, BookOpen, CalendarDays, ShieldAlert, ExternalLink, LogOut, Ticket, Sparkles } from 'lucide-react';
import { esEnso } from '../lib/rutasEnso';
import { Locale } from '../lib/types';

export const IDIOMAS: { value: Locale; label: string; lang: string }[] = [
  { value: 'es', label: 'ES', lang: 'es' },
  { value: 'en', label: 'EN', lang: 'en' },
  { value: 'ja', label: '日本語', lang: 'ja' },
];

const campo =
  'min-h-toque bg-superficie-alta border border-borde rounded-campo px-3 text-nota font-bold text-texto foco-linterna cursor-pointer';

export const Navigation: React.FC = () => {
  const [location] = useLocation();
  const { abrirPedido, setAsistente } = useSitio();
  const { locale, setLocale, cartTotalCount, pricing, activeCoupon, session, logout, t } = useApp();

  const [cookieBlocked, setCookieBlocked] = useState(false);

  // Inside an iframe (preview) the session cookie may be blocked.
  React.useEffect(() => {
    if (window.self !== window.top && !document.cookie.includes('kns_')) setCookieBlocked(true);
  }, []);

  const cuentaHref = session?.kind === 'staff' ? '/admin/dashboard' : session ? '/account' : '/account/login';
  // The «Ensō» screens draw their own header.
  const enso = esEnso(location);
  const activo = (href: string) => (href === '/' ? location === '/' : location.startsWith(href));

  const enlacesEscritorio = [
    { href: '/menu', label: t('nav.menu') },
    { href: '/reservations', label: t('nav.reserve') },
    { href: '/rewards', label: t('nav.rewards') },
  ];

  const enlacesMovil = [
    { href: '/', label: t('nav.home'), icon: HomeIcon },
    { href: '/menu', label: t('nav.menu'), icon: BookOpen },
    { href: '/reservations', label: t('nav.reserve'), icon: CalendarDays },
    { href: '/account', label: t('nav.yourAccount'), icon: User },
  ];

  const casilla = enso
    ? 'flex flex-col items-center justify-center gap-1 min-h-16 text-[0.8125rem] touch-manipulation'
    : 'flex flex-col items-center justify-center gap-0.5 min-h-16 text-nota foco-linterna touch-manipulation';

  return (
    <>
      <a
        href="#contenido"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 bg-superficie-alta text-texto px-4 py-3 rounded-pildora foco-linterna"
      >
        {t('nav.skip')}
      </a>

      {cookieBlocked && (
        <div role="status" className="bg-superficie-alta text-texto text-nota px-margen py-3 flex flex-wrap items-center gap-x-4 gap-y-2">
          <span className="flex items-start gap-2">
            <ShieldAlert size={18} className="shrink-0 mt-0.5 text-error" aria-hidden="true" />
            {t('nav.cookieBlocked')}
          </span>
          <a
            href={window.location.href}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 min-h-toque font-bold underline underline-offset-4 foco-linterna"
          >
            {t('nav.openNewTab')} <ExternalLink size={16} aria-hidden="true" />
          </a>
        </div>
      )}

      {activeCoupon && (
        <div className="bg-superficie border-b border-divisor px-margen py-2 text-nota">
          <div className="max-w-6xl mx-auto flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
            <span className="flex items-center gap-2">
              <Ticket size={18} className="text-acento-texto shrink-0" aria-hidden="true" />
              <span className="font-bold text-acento-texto tracking-wide">{activeCoupon.code}</span>
              <span>· {t('cart.applied')}</span>
            </span>
            {pricing.savingsTotalMinor > 0 && (
              <span>
                {t('cart.savings')}: <Price linterna amountMinor={pricing.savingsTotalMinor} className="font-bold" />
              </span>
            )}
          </div>
        </div>
      )}

      {!enso && (
      <header className="sticky top-0 z-30 bg-fondo/95 backdrop-blur-sm border-b border-divisor">
        <div className="max-w-6xl mx-auto px-margen h-16 flex items-center justify-between gap-3">
          <Link href="/" className="flex items-center gap-2 min-h-toque foco-linterna rounded-campo">
            <span className="font-titulo font-bold text-plato tracking-wide" translate="no">Kaonashi</span>
            <span className="hidden sm:inline font-titulo font-semibold text-nota" lang="ja" translate="no">
              カオナシ
            </span>
          </Link>

          <nav aria-label={t('nav.mainLabel')} className="hidden lg:flex items-center gap-8">
            {enlacesEscritorio.map((e) => (
              <Link
                key={e.href}
                href={e.href}
                aria-current={activo(e.href) ? 'page' : undefined}
                className={`min-h-toque inline-flex items-center border-b-2 foco-linterna motion-safe:transition-colors duration-(--duracion-rapida) ${
                  activo(e.href) ? 'border-indicador text-acento-texto font-bold' : 'border-transparent text-texto hover:border-borde'
                }`}
              >
                {e.label}
              </Link>
            ))}
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <label className="sr-only" htmlFor="nav-idioma">
              {t('nav.language')}
            </label>
            <select id="nav-idioma" value={locale} onChange={(e) => setLocale(e.target.value as Locale)} className={campo}>
              {IDIOMAS.map((i) => (
                <option key={i.value} value={i.value} lang={i.lang}>
                  {i.label}
                </option>
              ))}
            </select>

            <Link
              href={cuentaHref}
              className="hidden lg:inline-flex items-center gap-2 min-h-toque px-4 rounded-pildora border border-borde text-nota font-bold foco-linterna hover:bg-superficie-alta"
            >
              <User size={18} aria-hidden="true" />
              <span className="max-w-[10rem] truncate">{session ? session.name : t('nav.signIn')}</span>
            </Link>
            {session && (
              <button
                type="button"
                onClick={logout}
                aria-label={t('auth.signOut')}
                title={t('auth.signOut')}
                className="hidden lg:inline-flex items-center justify-center min-h-toque min-w-toque rounded-pildora text-texto foco-linterna hover:bg-superficie-alta"
              >
                <LogOut size={18} aria-hidden="true" />
              </button>
            )}

            <button
              type="button"
              onClick={abrirPedido}
              aria-label={cartTotalCount > 0 ? t('nav.cartCount', { n: cartTotalCount }) : t('nav.cartOpen')}
              className="inline-flex items-center justify-center gap-1.5 min-h-toque min-w-toque px-3 rounded-pildora border border-borde text-texto foco-linterna hover:bg-superficie-alta"
            >
              <ShoppingBag size={20} aria-hidden="true" />
              {cartTotalCount > 0 && (
                <span className="text-nota font-bold tabular-nums" aria-hidden="true">
                  {cartTotalCount}
                </span>
              )}
            </button>
          </div>
        </div>
      </header>
      )}

      {/* Phones: bottom navigation, thumb-reachable */}
      <nav
        aria-label={t('nav.mainLabel')}
        className={`lg:hidden fixed bottom-0 inset-x-0 z-30 pb-[env(safe-area-inset-bottom)] ${
          enso ? 'enso bg-hueso! text-sumi border-t border-sumi/10' : 'bg-superficie border-t border-divisor'
        }`}
      >
        <ul className="flex">
          {enlacesMovil.map(({ href, label, icon: Icon }) => {
            const destino = href === '/account' ? cuentaHref : href;
            const actual = href === '/account' ? location.startsWith('/account') : activo(href);
            return (
              <li key={href} className="flex-auto min-w-12 whitespace-nowrap">
                <Link
                  href={destino}
                  aria-current={actual ? 'page' : undefined}
                  className={`${casilla} ${
                    actual ? (enso ? 'font-normal underline underline-offset-4 decoration-oro' : 'text-acento-texto font-bold') : enso ? '' : 'text-texto'
                  }`}
                >
                  <Icon size={22} aria-hidden="true" />
                  <span>{label}</span>
                </Link>
              </li>
            );
          })}
          <li className="flex-auto min-w-12 whitespace-nowrap">
            <button type="button" onClick={() => setAsistente(true)} aria-haspopup="dialog" className={`${casilla} w-full cursor-pointer ${enso ? '' : 'text-texto'}`}>
              <Sparkles size={22} aria-hidden="true" />
              <span>{t('nav.ask')}</span>
            </button>
          </li>
        </ul>
      </nav>
    </>
  );
};
