import React from 'react';
import { Link, useLocation } from 'wouter';
import { useApp } from '../context/AppContext';
import { MapPin, MessageCircle, Instagram, Clock } from 'lucide-react';

const enlace = 'inline-flex items-center gap-3 min-h-toque foco-linterna rounded-campo hover:underline underline-offset-4';

export const SiteFooter: React.FC = () => {
  const { t, activeBranch } = useApp();
  const [location] = useLocation();
  const maps = activeBranch.mapsUrl || 'https://maps.app.goo.gl/oWPBRTTv9H7WweCMA';
  const ig = activeBranch.instagram || 'kaonashi_co';
  const explorar: [string, string][] = [
    ['/menu', t('nav.menu')],
    ['/reservations', t('nav.reserve')],
    ['/rewards', t('nav.rewards')],
    ['/tiempos-humanos', t('order.policyLink')],
    ['/legal/privacy', t('auth.privacy')],
    ['/legal/terms', t('auth.terms')],
    ['/login', t('footer.staff')],
  ];

  // Home page («La carta que cobra vida»): the short ink footer of the prototype, with the legal links kept.
  if (location === '/') {
    const enlaceCv = 'inline-flex items-center min-h-12 foco-carta rounded-sm underline-offset-4 [@media(hover:hover)]:hover:underline';
    return (
      <footer className="carta-viva sobre-tinta bg-tinta text-papel font-carta px-orilla pt-15 pb-[calc(6rem+env(safe-area-inset-bottom))] lg:pb-18 flex flex-col items-center gap-2.5 text-center">
        <p className="font-marca font-light text-[1.875rem] tracking-[0.32em] pl-[0.32em]" translate="no">
          KAONASHI
        </p>
        <p className="text-[0.9375rem] text-niebla flex flex-wrap justify-center gap-x-2">
          <a href={`https://wa.me/${activeBranch.whatsapp || '573193978815'}`} target="_blank" rel="noopener noreferrer" className={enlaceCv}>
            {activeBranch.phone || '319 397 8815'}
          </a>
          <span aria-hidden="true" className="inline-flex items-center">·</span>
          <a href={`https://instagram.com/${ig}`} target="_blank" rel="noopener noreferrer" className={enlaceCv}>
            @{ig}
          </a>
        </p>
        <nav aria-label={t('footer.explore')} className="mt-4">
          <ul className="flex flex-wrap justify-center gap-x-6 text-etiqueta text-niebla">
            {explorar.map(([href, label]) => (
              <li key={href}>
                <Link href={href} className={enlaceCv}>
                  {label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      </footer>
    );
  }

  return (
    // Bottom padding leaves room for the phone navigation bar.
    <footer className="mt-seccion border-t border-divisor bg-superficie pb-24 lg:pb-0">
      <div className="max-w-6xl mx-auto px-margen py-seccion grid gap-bloque sm:grid-cols-3 text-nota">
        <div className="space-y-2">
          <p className="font-titulo font-bold text-plato" translate="no">
            Kaonashi{' '}
            <span className="font-semibold text-nota" lang="ja">
              カオナシ
            </span>
          </p>
          <p className="font-bold">{t('nav.tagline')}</p>
          <p className="max-w-[40ch]">{t('footer.tagline')}</p>
        </div>

        <div>
          <h2 className="font-titulo font-semibold text-precio mb-2">{t('footer.findUs')}</h2>
          <ul>
            <li>
              <a href={maps} target="_blank" rel="noopener noreferrer" className={enlace}>
                <MapPin size={18} className="shrink-0" aria-hidden="true" /> {activeBranch.address}
              </a>
            </li>
            <li>
              <a href={maps} target="_blank" rel="noopener noreferrer" className={enlace}>
                <Clock size={18} className="shrink-0" aria-hidden="true" /> {t('home.rhythmCta')}
              </a>
            </li>
            <li>
              <a href={`https://wa.me/${activeBranch.whatsapp || '573193978815'}`} target="_blank" rel="noopener noreferrer" className={enlace}>
                <MessageCircle size={18} className="shrink-0" aria-hidden="true" /> WhatsApp {activeBranch.phone || '319 397 8815'}
              </a>
            </li>
            <li>
              <a href={`https://instagram.com/${ig}`} target="_blank" rel="noopener noreferrer" className={enlace}>
                <Instagram size={18} className="shrink-0" aria-hidden="true" /> @{ig}
              </a>
            </li>
          </ul>
        </div>

        <div>
          <h2 className="font-titulo font-semibold text-precio mb-2">{t('footer.explore')}</h2>
          <ul>
            {explorar.map(([href, label]) => (
              <li key={href}>
                <Link href={href} className={enlace}>
                  {label}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </footer>
  );
};
