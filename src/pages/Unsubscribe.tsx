import React, { useEffect, useState } from 'react';
import { useRoute, Link } from 'wouter';
import { Check, ArrowLeft } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { botonSecundario, hoja, enlace, EncabezadoPagina } from '../components/linterna';

export const Unsubscribe: React.FC = () => {
  const [, params] = useRoute('/u/:token');
  const token = params?.token;
  const { t } = useApp();

  // The server decides: the screen only changes once the opt-out or the erasure is saved.
  const [estado, setEstado] = useState<'cargando' | 'invalido' | 'subscribed' | 'unsubscribed' | 'erased'>('cargando');
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!token) return setEstado('invalido');
    fetch(`/api/u/${encodeURIComponent(token)}`)
      .then(async (r) => (r.ok ? setEstado((await r.json()).state) : setEstado(r.status === 404 ? 'invalido' : 'subscribed')))
      .catch(() => setEstado('subscribed'));
  }, [token]);

  const enviar = async (accion: 'unsubscribe' | 'erase') => {
    if (!token || enviando) return;
    setEnviando(true);
    setError('');
    try {
      const r = await fetch(`/api/u/${encodeURIComponent(token)}/${accion}`, { method: 'POST' });
      if (r.status === 404) return setEstado('invalido');
      if (!r.ok) throw new Error(String(r.status));
      setEstado((await r.json()).state);
    } catch {
      setError(t('unsub.error'));
    } finally {
      setEnviando(false);
    }
  };

  const unsubscribed = estado === 'unsubscribed';
  const erased = estado === 'erased';

  return (
    <div className="max-w-md mx-auto px-margen pt-bloque lg:pt-seccion pb-seccion space-y-bloque">
      <EncabezadoPagina kanji="お知らせ" titulo={t('unsub.title')}>
        <p>{t('unsub.body')}</p>
      </EncabezadoPagina>

      <section className={`${hoja} p-6 space-y-4`} aria-live="polite">
        {estado === 'cargando' ? (
          <p>{t('unsub.loading')}</p>
        ) : estado === 'invalido' ? (
          <div className="space-y-2">
            <h2 className="font-titulo font-semibold text-plato">{t('unsub.invalidTitle')}</h2>
            <p>{t('unsub.invalidBody')}</p>
          </div>
        ) : erased ? (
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
              <button type="button" onClick={() => enviar('erase')} disabled={enviando} className={`${botonSecundario} w-full`}>
                {enviando ? t('unsub.saving') : t('unsub.eraseCta')}
              </button>
            </div>
          </>
        ) : (
          <>
            <p>{t('unsub.explain')}</p>
            <button type="button" onClick={() => enviar('unsubscribe')} disabled={enviando} className={`${botonSecundario} w-full`}>
              {enviando ? t('unsub.saving') : t('unsub.cta')}
            </button>
          </>
        )}
        {error && (
          <p role="alert" className="text-error font-bold">
            {error}
          </p>
        )}
      </section>

      <Link href="/" className={`${enlace} inline-flex items-center gap-2 min-h-toque`}>
        <ArrowLeft size={18} aria-hidden="true" /> {t('unsub.back')}
      </Link>
    </div>
  );
};
