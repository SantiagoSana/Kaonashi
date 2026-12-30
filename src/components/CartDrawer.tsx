import React, { useRef, useState } from 'react';
import { useLocation } from 'wouter';
import { useApp } from '../context/AppContext';
import { optionsText } from '../lib/modifiers';
import { Price } from './Price';
import { CircleAlert, X } from 'lucide-react';
import { ENSO } from '../lib/imagenesCarta';
import { useDialogo } from '../lib/useDialogo';

/** Server code of a refused coupon → message in `errors`. Anything else gets the generic one, never the code. */
const ERROR_CUPON: Record<string, string> = {
  COUPON_UNKNOWN: 'couponNotFound',
  COUPON_EXPIRED: 'codeExpired',
  COUPON_EXHAUSTED: 'codeExpired',
  COUPON_LEAD_REQUIRED: 'couponLeadRequired',
};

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
  const titulo = useRef<HTMLHeadingElement>(null);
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
        setCouponError(ERROR_CUPON[data.error] || 'generic');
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

  // The line under the finger disappears: keep the keyboard inside the sheet.
  const quitar = (accion: () => void) => {
    accion();
    titulo.current?.focus();
  };

  return (
    <div className="en-p-velo" onClick={onClose}>
      <div ref={panel} role="dialog" aria-modal="true" aria-labelledby="pedido-titulo" onClick={(e) => e.stopPropagation()} className="enso en-washi en-ped en-p-hoja">
        <div className="en-p-hoja-cab">
          <h2 id="pedido-titulo" ref={titulo} tabIndex={-1} className="en-disp en-minus">
            {t('cart.title')} {count > 0 && <span className="en-num-t">({count})</span>}
          </h2>
          <button type="button" onClick={onClose} aria-label={t('menu.close')} className="en-btn en-btn-icono">
            <X size={20} strokeWidth={1.5} aria-hidden="true" />
          </button>
        </div>

        <div className="en-p-hoja-cuerpo">
          {cart.length === 0 ? (
            <div className="en-p-vacio">
              <img src={ENSO.tinta.srcPeq} width={ENSO.tinta.w} height={ENSO.tinta.h} alt="" />
              <p className="en-disp">{t('cart.empty')}</p>
              <button
                type="button"
                data-autofoco
                onClick={() => {
                  onClose();
                  setLocation('/menu');
                }}
                className="en-btn en-btn-tinta"
              >
                {t('cart.emptyCta')}
              </button>
            </div>
          ) : (
            <ul>
              {pricing.lines.map((line, idx) => (
                <li key={`${line.lineKey}_${idx}`} className="en-p-linea">
                  <div className="en-p-linea-cab">
                    <h3 className="en-disp en-minus en-p-nombre">{line.name}</h3>
                    <Price linterna amountMinor={line.grossSubtotalMinor} className="en-m-precio" />
                  </div>
                  {!!line.selectedModifiers?.length && <p className="en-p-nota">{optionsText(line.selectedModifiers, locale)}</p>}
                  {line.totalDiscountMinor > 0 && (
                    <p className="en-p-nota en-num-t">
                      {t('cart.discount')}: −<Price linterna amountMinor={line.totalDiscountMinor} />
                    </p>
                  )}
                  {line.isGift ? (
                    <p className="en-p-nota">{t('cart.giftItem')}</p>
                  ) : (
                    <div className="en-p-linea-pie">
                      <div className="en-m-paso" role="group" aria-label={`${t('cart.quantity')}: ${line.name}`}>
                        <button
                          type="button"
                          onClick={() => (line.qty > 1 ? updateCartQty(line.lineKey, line.qty - 1) : quitar(() => removeFromCart(line.lineKey)))}
                          aria-label={t('cart.less', { name: line.name })}
                        >
                          −
                        </button>
                        <span aria-live="polite">{line.qty}</span>
                        <button type="button" onClick={() => updateCartQty(line.lineKey, line.qty + 1)} aria-label={t('cart.more', { name: line.name })}>
                          +
                        </button>
                      </div>
                      <button type="button" onClick={() => quitar(() => removeFromCart(line.lineKey))} className="en-p-enlace">
                        {t('cart.remove')}
                        <span className="sr-only"> {line.name}</span>
                      </button>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}

          {cart.length > 0 && (
            <div className="en-p-cupon">
              {activeCoupon ? (
                <div className="en-p-cupon-fila">
                  <p>
                    {activeCoupon.code} · {t('cart.applied')}
                  </p>
                  <button type="button" onClick={() => quitar(() => setActiveCoupon(null))} className="en-p-enlace">
                    {t('cart.remove')}
                    <span className="sr-only"> {activeCoupon.code}</span>
                  </button>
                </div>
              ) : (
                <form onSubmit={handleApplyCoupon} className="grid gap-2">
                  <label htmlFor="pedido-cupon">{t('cart.couponLabel')}</label>
                  <div className="en-p-cupon-fila">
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
                      className="en-m-campo"
                    />
                    <button type="submit" disabled={isApplying || !couponInput.trim()} className="en-btn shrink-0">
                      {isApplying ? '…' : t('cart.apply')}
                    </button>
                  </div>
                </form>
              )}
              {couponError && (
                <p role="alert" id="pedido-cupon-error" className="en-p-error">
                  <CircleAlert size={16} aria-hidden="true" />
                  {t(`errors.${couponError}`)}
                </p>
              )}
            </div>
          )}
        </div>

        {cart.length > 0 && (
          <div className="en-p-hoja-pie">
            <dl className="en-p-cuenta">
              {pricing.totalDiscountMinor > 0 && (
                <>
                  <div>
                    <dt>{t('cart.subtotal')}</dt>
                    <dd>
                      <Price linterna amountMinor={pricing.grossSubtotalMinor} />
                    </dd>
                  </div>
                  <div>
                    <dt>{t('cart.discount')}</dt>
                    <dd>
                      −<Price linterna amountMinor={pricing.totalDiscountMinor} />
                    </dd>
                  </div>
                </>
              )}
              {pricing.taxMinor > 0 && (
                <div>
                  <dt>{t('cart.tax')}</dt>
                  <dd>
                    <Price linterna amountMinor={pricing.taxMinor} />
                  </dd>
                </div>
              )}
              <div className="en-p-total">
                <dt>{t('cart.total')}</dt>
                <dd>
                  <Price linterna amountMinor={pricing.totalMinor} className="en-m-precio" />
                </dd>
              </div>
            </dl>
            <button type="button" onClick={handleCheckoutClick} className="en-btn en-btn-tinta en-p-ancho">
              {t('cart.checkout')}
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
