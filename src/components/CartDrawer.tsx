import React, { useRef, useState } from 'react';
import { useLocation } from 'wouter';
import { useApp } from '../context/AppContext';
import { optionsText } from '../lib/modifiers';
import { Price } from './Price';
import { X, Plus, Minus, Trash2, Ticket, ArrowRight } from 'lucide-react';
import { botonPrincipal, botonSecundario, botonIcono, campo, etiqueta, chip, Mensaje, useDialogo } from './linterna';

interface CartDrawerProps {
  isOpen: boolean;
  onClose: () => void;
}

export const CartDrawer: React.FC<CartDrawerProps> = ({ isOpen, onClose }) => {
  const [, setLocation] = useLocation();
  const {
    cart,
    updateCartQty,
    removeFromCart,
    clearCart,
    activeCoupon,
    setActiveCoupon,
    pricing,
    t,
    locale,
  } = useApp();

  const [couponInput, setCouponInput] = useState('');
  const [couponError, setCouponError] = useState('');
  const [isApplying, setIsApplying] = useState(false);
  const panel = useRef<HTMLDivElement>(null);
  useDialogo(isOpen, panel, onClose);

  if (!isOpen) return null;

  const handleApplyCoupon = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!couponInput.trim()) return;

    setIsApplying(true);
    setCouponError('');

    try {
      const res = await fetch('/api/coupons/claim', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ couponCode: couponInput.trim().toUpperCase() }),
      });
      const data = await res.json();
      if (!res.ok) {
        setCouponError(data.error || 'COUPON_NOT_FOUND');
      } else {
        setActiveCoupon(data.coupon);
        setCouponInput('');
      }
    } catch {
      setCouponError('networkError');
    } finally {
      setIsApplying(false);
    }
  };

  const handleCheckoutClick = () => {
    onClose();
    setLocation('/checkout');
  };

  const count = cart.reduce((acc, i) => acc + i.qty, 0);

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div className="fixed inset-0 bg-fondo/80 backdrop-blur-sm" onClick={onClose} aria-hidden="true" />

      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby="pedido-titulo"
        className="relative z-10 w-full max-w-md h-full bg-superficie shadow-hoja flex flex-col overscroll-contain"
      >
        <div className="px-margen py-3 border-b border-divisor flex items-center justify-between gap-3">
          <h2 id="pedido-titulo" className="font-titulo font-semibold text-seccion">
            {t('cart.title')} {count > 0 && <span className="font-texto text-precio tabular-nums">({count})</span>}
          </h2>
          <button type="button" onClick={onClose} aria-label={t('menu.close')} className={botonIcono}>
            <X size={20} aria-hidden="true" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto overscroll-contain px-margen py-bloque space-y-bloque">
          {cart.length === 0 ? (
            <div className="py-seccion text-center space-y-4">
              <p className="max-w-[30ch] mx-auto">{t('cart.empty')}</p>
              <button
                type="button"
                data-autofoco
                onClick={() => {
                  onClose();
                  setLocation('/menu');
                }}
                className={botonSecundario}
              >
                {t('cart.emptyCta')}
              </button>
            </div>
          ) : (
            <ul className="divide-y divide-divisor">
              {pricing.lines.map((line, idx) => (
                <li key={`${line.lineKey}_${idx}`} className="py-4 first:pt-0 space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h3 className="font-titulo font-semibold text-plato break-words">{line.name}</h3>
                      {line.selectedModifiers && line.selectedModifiers.length > 0 && (
                        <p className="text-nota mt-1 break-words">{optionsText(line.selectedModifiers, locale)}</p>
                      )}
                    </div>
                    <div className="text-right shrink-0">
                      <Price linterna amountMinor={line.grossSubtotalMinor} className="text-precio font-bold text-acento-texto" />
                      {line.totalDiscountMinor > 0 && (
                        <p className="text-nota font-bold text-exito">
                          −<Price linterna amountMinor={line.totalDiscountMinor} />
                        </p>
                      )}
                    </div>
                  </div>

                  {line.isGift ? (
                    <span className={chip}>{t('cart.giftItem')}</span>
                  ) : (
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-1" role="group" aria-label={`${t('cart.quantity')}: ${line.name}`}>
                        <button
                          type="button"
                          onClick={() => updateCartQty(line.lineKey, line.qty - 1)}
                          aria-label={t('cart.less', { name: line.name })}
                          className={botonIcono}
                        >
                          <Minus size={18} aria-hidden="true" />
                        </button>
                        <span className="min-w-10 text-center font-bold tabular-nums" aria-live="polite">
                          {line.qty}
                        </span>
                        <button
                          type="button"
                          onClick={() => updateCartQty(line.lineKey, line.qty + 1)}
                          aria-label={t('cart.more', { name: line.name })}
                          className={botonIcono}
                        >
                          <Plus size={18} aria-hidden="true" />
                        </button>
                      </div>
                      <button
                        type="button"
                        onClick={() => removeFromCart(line.lineKey)}
                        aria-label={t('cart.removeNamed', { name: line.name })}
                        className={`${botonSecundario} text-nota`}
                      >
                        <Trash2 size={18} aria-hidden="true" /> {t('cart.remove')}
                      </button>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}

          {cart.length > 0 && (
            <div className="border-t border-divisor pt-bloque space-y-3">
              {activeCoupon ? (
                <div className="flex items-center justify-between gap-3">
                  <span className="inline-flex items-center gap-2 font-bold">
                    <Ticket size={18} aria-hidden="true" /> {activeCoupon.code} · {t('cart.applied')}
                  </span>
                  <button type="button" onClick={() => setActiveCoupon(null)} className={`${botonSecundario} text-nota`}>
                    {t('cart.remove')}
                  </button>
                </div>
              ) : (
                <form onSubmit={handleApplyCoupon}>
                  <label htmlFor="pedido-cupon" className={etiqueta}>
                    {t('cart.couponLabel')}
                  </label>
                  <div className="flex gap-2">
                    <input
                      id="pedido-cupon"
                      name="cupon"
                      type="text"
                      autoComplete="off"
                      autoCapitalize="characters"
                      spellCheck={false}
                      value={couponInput}
                      onChange={(e) => setCouponInput(e.target.value)}
                      placeholder="ABRAZO…"
                      aria-invalid={couponError ? true : undefined}
                      aria-describedby={couponError ? 'pedido-cupon-error' : undefined}
                      className={`${campo} uppercase tracking-wide`}
                    />
                    <button type="submit" disabled={isApplying || !couponInput.trim()} className={`${botonSecundario} shrink-0`}>
                      {isApplying ? '…' : t('cart.apply')}
                    </button>
                  </div>
                </form>
              )}
              {couponError && (
                <Mensaje tipo="error" className="text-nota">
                  <span id="pedido-cupon-error">{t(`errors.${couponError}`) || couponError}</span>
                </Mensaje>
              )}
            </div>
          )}
        </div>

        {cart.length > 0 && (
          <div className="px-margen pt-4 pb-[max(1rem,env(safe-area-inset-bottom))] border-t border-divisor space-y-4">
            <dl className="space-y-1.5">
              <div className="flex justify-between">
                <dt>{t('cart.subtotal')}</dt>
                <dd>
                  <Price linterna amountMinor={pricing.grossSubtotalMinor} />
                </dd>
              </div>
              {pricing.totalDiscountMinor > 0 && (
                <div className="flex justify-between font-bold text-exito">
                  <dt>{t('cart.discount')}</dt>
                  <dd>
                    −<Price linterna amountMinor={pricing.totalDiscountMinor} />
                  </dd>
                </div>
              )}
              <div className="flex justify-between text-nota">
                <dt>{t('cart.tax')}</dt>
                <dd>
                  <Price linterna amountMinor={pricing.taxMinor} />
                </dd>
              </div>
              <div className="flex justify-between pt-2 border-t border-divisor text-precio font-bold">
                <dt>{t('cart.total')}</dt>
                <dd className="text-acento-texto">
                  <Price linterna amountMinor={pricing.totalMinor} />
                </dd>
              </div>
            </dl>

            <button type="button" onClick={handleCheckoutClick} className={`${botonPrincipal} w-full`}>
              {t('cart.checkout')} <ArrowRight size={20} aria-hidden="true" />
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
