import React, { useRef, useState } from 'react';
import { useApp } from '../context/AppContext';
import { X, Gift, Check, RefreshCw } from 'lucide-react';
import { botonPrincipal, botonSecundario, botonIcono, hoja, Mensaje, useDialogo } from './linterna';

interface OmikujiModalProps {
  isOpen: boolean;
  onClose: () => void;
}

interface OmikujiResult {
  blessing: 'daikichi' | 'chukichi' | 'shokichi' | 'kichi' | 'suekichi';
  kanji: string;
  label: { es: string; en: string; ja: string };
  waka: { es: string; en: string; ja: string };
  coupon: any;
  discountDesc: string;
  luckyColor: string;
  luckyDish: string;
}

export const OmikujiModal: React.FC<OmikujiModalProps> = ({ isOpen, onClose }) => {
  const { locale, t, setWalletCoupon } = useApp();
  const [isShaking, setIsShaking] = useState(false);
  const [result, setResult] = useState<OmikujiResult | null>(null);
  const [isClaimed, setIsClaimed] = useState(false);
  const [loading, setLoading] = useState(false);
  const panel = useRef<HTMLDivElement>(null);
  useDialogo(isOpen, panel, onClose);

  if (!isOpen) return null;

  const handleDraw = async () => {
    setIsShaking(true);
    setLoading(true);

    try {
      const res = await fetch('/api/omikuji/draw', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sessionId: 'guest_session' }),
      });
      const data = await res.json();

      // A short pause, so the draw feels like a gesture (instant with reduced motion).
      const pausa = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 1200;
      setTimeout(() => {
        setIsShaking(false);
        setLoading(false);
        if (data.ok) {
          setResult(data);
          setIsClaimed(false);
        }
      }, pausa);
    } catch {
      setIsShaking(false);
      setLoading(false);
    }
  };

  const handleClaim = () => {
    if (!result?.coupon) return;
    setWalletCoupon(result.coupon);
    setIsClaimed(true);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-margen bg-fondo/85 backdrop-blur-sm">
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby="omikuji-titulo"
        className={`relative w-full max-w-md ${hoja} shadow-hoja p-6 sm:p-8 text-center max-h-[92dvh] overflow-y-auto overscroll-contain`}
      >
        <button type="button" onClick={onClose} aria-label={t('menu.close')} className={`${botonIcono} absolute top-4 right-4`}>
          <X size={20} aria-hidden="true" />
        </button>

        {!result ? (
          <div className="space-y-5 pt-6">
            <h2 id="omikuji-titulo" className="font-titulo font-semibold text-seccion">
              {t('omikuji.title')}
            </h2>
            <p className="max-w-[32ch] mx-auto">{t('omikuji.subtitle')}</p>

            {/* The box: a simple wooden cylinder with its name, no characters */}
            <div className="py-4 flex justify-center" aria-hidden="true">
              <div
                className={`w-24 h-40 rounded-hoja bg-superficie-alta shadow-marco flex items-center justify-center motion-safe:transition-transform duration-(--duracion-media) ${
                  isShaking ? 'motion-safe:rotate-6' : ''
                }`}
              >
                <span className="font-titulo font-semibold text-plato [writing-mode:vertical-rl] tracking-widest">おみくじ</span>
              </div>
            </div>

            <button type="button" onClick={handleDraw} disabled={loading || isShaking} className={`${botonPrincipal} w-full`}>
              <span aria-live="polite">{isShaking ? t('omikuji.drawing') : t('omikuji.shakeCta')}</span>
            </button>
          </div>
        ) : (
          <div className="space-y-5 pt-14" aria-live="polite">
            {/* The paper slip unrolls from the top (clip-path, see .omikuji-papel). Only the fortune is
                clipped: the coupon code and the buttons below are always in place. */}
            <div className="omikuji-papel bg-superficie-alta shadow-marco rounded-hoja px-5 py-6 space-y-4">
              <p className="font-titulo font-semibold text-[3rem] leading-none tracking-widest" lang="ja">
                {result.kanji}
              </p>
              <h2 id="omikuji-titulo" className="font-titulo font-semibold text-seccion">
                {result.label[locale] || result.label.es}
              </h2>
              <blockquote className="max-w-[36ch] mx-auto text-pretty">“{result.waka[locale] || result.waka.es}”</blockquote>
            </div>

            <div className="border border-borde rounded-hoja p-4 space-y-1">
              <p className="inline-flex items-center gap-2 font-bold">
                <Gift size={18} aria-hidden="true" /> {result.discountDesc.replace(` · ${result.coupon.code}`, '')}
              </p>
              <p className="text-precio font-bold tracking-wider" translate="no">
                {result.coupon.code}
              </p>
            </div>

            {isClaimed ? (
              <Mensaje tipo="exito" className="inline-flex items-center gap-2">
                <Check size={20} aria-hidden="true" /> {t('omikuji.claimed')}
              </Mensaje>
            ) : (
              <button type="button" onClick={handleClaim} className={`${botonPrincipal} w-full`}>
                <Gift size={20} aria-hidden="true" /> {t('omikuji.claimPrize')}
              </button>
            )}

            <button type="button" onClick={() => setResult(null)} className={`${botonSecundario} w-full text-nota`}>
              <RefreshCw size={16} aria-hidden="true" /> {t('omikuji.again')}
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
