import React from 'react';
import { Link, useLocation } from 'wouter';
import { useApp } from '../context/AppContext';
import { esEnso } from '../lib/rutasEnso';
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

  // Home page («Ensō»): the prototype's one-line ink footer, with the legal links kept.
  if (location === '/') {
    return (
      <footer className="enso en-oscuro en-pie">
        <p className="en-logo" translate="no">
          KAONASHI
        </p>
        <a href={maps} target="_blank" rel="noopener noreferrer">
          {activeBranch.address}
        </a>
        <p>
          <a href={`https://wa.me/${activeBranch.whatsapp || '573193978815'}`} target="_blank" rel="noopener noreferrer">
            {activeBranch.phone || '319 397 8815'}
          </a>
          <span aria-hidden="true"> · </span>
          <a href={`https://instagram.com/${ig}`} target="_blank" rel="noopener noreferrer">
            @{ig}
          </a>
        </p>
        <nav aria-label={t('footer.explore')} className="en-pie-legal">
          <ul>
            {explorar.map(([href, label]) => (
              <li key={href}>
                <Link href={href}>{label}</Link>
              </li>
            ))}
          </ul>
        </nav>
      </footer>
    );
  }

  // Menu and payment («Ensō»): the prototype's closing note on washi, with the legal links kept.
  if (esEnso(location)) {
    return (
      <footer className="enso en-washi en-m-pie">
        <div className="en-m-cont">
          <div className="en-m-nota">
            <p>{t('carta.tarjeta')}</p>
            <p>
              <a href={maps} target="_blank" rel="noopener noreferrer">
                {activeBranch.address}
              </a>
              <span aria-hidden="true"> · </span>
              <a href={`https://wa.me/${activeBranch.whatsapp || '573193978815'}`} target="_blank" rel="noopener noreferrer">
                {activeBranch.phone || '319 397 8815'}
              </a>
            </p>
          </div>
          <nav aria-label={t('footer.explore')}>
            <ul>
              {explorar.map(([href, label]) => (
                <li key={href}>
                  <Link href={href}>{label}</Link>
                </li>
              ))}
            </ul>
          </nav>
        </div>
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
