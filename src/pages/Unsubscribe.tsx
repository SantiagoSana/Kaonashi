import React, { useState } from 'react';
import { useRoute, Link } from 'wouter';
import { Check, ArrowLeft } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { botonSecundario, hoja, enlace, EncabezadoPagina } from '../components/linterna';

export const Unsubscribe: React.FC = () => {
  const [, params] = useRoute('/u/:token');
  const token = params?.token;
  const { t } = useApp();

  const [unsubscribed, setUnsubscribed] = useState(false);
  const [erased, setErased] = useState(false);

  const handleUnsubscribe = () => {
    setUnsubscribed(true);
  };

  const handleEraseData = () => {
    setErased(true);
  };

  return (
    <div className="max-w-md mx-auto px-margen pt-bloque lg:pt-seccion pb-seccion space-y-bloque">
      <EncabezadoPagina kanji="お知らせ" titulo={t('unsub.title')}>
        <p>{t('unsub.body')}</p>
      </EncabezadoPagina>

      <section className={`${hoja} p-6 space-y-4`} aria-live="polite">
        {erased ? (
          <div className="space-y-2 text-center">
            <Check size={32} className="mx-auto text-exito" aria-hidden="true" />
            <h2 className="font-titulo font-semibold text-plato">{t('unsub.erasedTitle')}</h2>
            <p>{t('unsub.erasedBody')}</p>
          </div>
        ) : unsubscribed ? (
          <>
            <div className="space-y-2 text-center">
              <Check size={32} className="mx-auto text-exito" aria-hidden="true" />
              <h2 className="font-titulo font-semibold text-plato">{t('unsub.doneTitle')}</h2>
              <p>{t('unsub.doneBody')}</p>
            </div>
            <div className="pt-4 border-t border-divisor space-y-3">
              <p>{t('unsub.eraseAsk')}</p>
              <button type="button" onClick={handleEraseData} className={`${botonSecundario} w-full`}>
                {t('unsub.eraseCta')}
              </button>
            </div>
          </>
        ) : (
          <>
            <p>{t('unsub.explain')}</p>
            <button type="button" onClick={handleUnsubscribe} className={`${botonSecundario} w-full`}>
              {t('unsub.cta')}
            </button>
          </>
        )}
      </section>

      <Link href="/" className={`${enlace} inline-flex items-center gap-2 min-h-toque`}>
        <ArrowLeft size={18} aria-hidden="true" /> {t('unsub.back')}
      </Link>
    </div>
  );
};
