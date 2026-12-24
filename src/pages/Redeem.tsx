import React, { useState } from 'react';
import { useLocation } from 'wouter';
import { useApp } from '../context/AppContext';
import { Check, ArrowRight } from 'lucide-react';
import { botonPrincipal, botonSecundario, campo, etiqueta, hoja, EncabezadoPagina, Mensaje } from '../components/linterna';

export const Redeem: React.FC = () => {
  const [, setLocation] = useLocation();
  const { setActiveCoupon, t } = useApp();
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [successCoupon, setSuccessCoupon] = useState<any>(null);
  const [isLoading, setIsLoading] = useState(false);

  const handleClaim = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!code.trim()) return;

    setIsLoading(true);
    setError('');

    try {
      const res = await fetch('/api/coupons/claim', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ couponCode: code.trim().toUpperCase() }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'COUPON_NOT_FOUND');
      } else {
        setActiveCoupon(data.coupon);
        setSuccessCoupon(data.coupon);
      }
    } catch {
      setError('networkError');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="max-w-md mx-auto px-margen pt-bloque lg:pt-seccion pb-seccion space-y-bloque">
      <EncabezadoPagina kanji="贈り物" titulo={t('redeem.title')}>
        <p>{t('redeem.body')}</p>
      </EncabezadoPagina>

      {successCoupon ? (
        <section role="status" className={`${hoja} shadow-hoja p-6 space-y-4 text-center`}>
          <Check size={40} className="mx-auto text-exito" aria-hidden="true" />
          <h2 className="font-titulo font-semibold text-seccion text-balance">{t('redeem.doneTitle')}</h2>
          <p className="text-precio font-bold tracking-wider" translate="no">
            {successCoupon.code}
          </p>
          <p>{t('redeem.doneBody')}</p>
          <button type="button" onClick={() => setLocation('/menu')} className={`${botonPrincipal} w-full`}>
            {t('redeem.goMenu')} <ArrowRight size={20} aria-hidden="true" />
          </button>
        </section>
      ) : (
        <form onSubmit={handleClaim} className={`${hoja} p-6 space-y-4`}>
          <div>
            <label htmlFor="canje-codigo" className={etiqueta}>
              {t('redeem.label')}
            </label>
            <input
              id="canje-codigo"
              name="codigo"
              type="text"
              required
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder={t('redeem.placeholder')}
              className={`${campo} text-center font-bold tracking-widest`}
            />
          </div>
          {error && <Mensaje tipo="error">{t(`errors.${error}`) || error}</Mensaje>}
          <button type="submit" disabled={isLoading || !code.trim()} className={`${botonSecundario} w-full`}>
            {isLoading ? t('redeem.checking') : t('redeem.cta')}
          </button>
        </form>
      )}
    </div>
  );
};
