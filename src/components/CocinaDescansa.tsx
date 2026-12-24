import React from 'react';
import { Moon, ExternalLink } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useCocina } from './SitioCliente';

/**
 * "The kitchen is resting" (docs/DISENO.md §9). Renders nothing while the kitchen is open.
 * The schedule is never written in the app: it always links to Google Maps.
 */
export const CocinaDescansa: React.FC<{ className?: string }> = ({ className = '' }) => {
  const { t, activeBranch } = useApp();
  const status = useCocina();
  if (status?.kitchenOpen !== false) return null;
  const maps = activeBranch.mapsUrl || 'https://maps.app.goo.gl/oWPBRTTv9H7WweCMA';

  return (
    <section role="status" className={`bg-superficie rounded-hoja shadow-hoja p-6 text-left space-y-3 ${className}`}>
      <h2 className="font-titulo font-semibold text-plato flex items-center gap-3">
        <Moon size={22} aria-hidden="true" /> {t('cocina.restingTitle')}
      </h2>
      <p className="max-w-[65ch]">{t('cocina.restingBody')}</p>
      {status.kitchenNote && <p className="max-w-[65ch] border-l-2 border-borde pl-3">{status.kitchenNote}</p>}
      <a
        href={maps}
        target="_blank"
        rel="noopener"
        className="inline-flex items-center gap-2 min-h-toque px-5 rounded-pildora border border-borde text-texto font-bold foco-linterna hover:bg-superficie-alta"
      >
        {t('home.rhythmCta')} <ExternalLink size={18} aria-hidden="true" />
      </a>
    </section>
  );
};
