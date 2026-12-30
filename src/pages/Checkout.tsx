import React, { useState } from 'react';
import { Link, useLocation } from 'wouter';
import { useApp } from '../context/AppContext';
import { optionsText } from '../lib/modifiers';
import { Price } from '../components/Price';
import { OrderType } from '../lib/types';
import { computePricing } from '../lib/pricing';
import { cardAdjustmentMinor } from '../lib/business';
import { Banknote, Check, CircleAlert, CreditCard, Globe, Landmark, LocateFixed, QrCode, ShoppingBag, Truck, Utensils } from 'lucide-react';
import { useCocina } from '../components/SitioCliente';
import { CabeceraEnso } from '../components/enso/CabeceraEnso';
import { ENSO } from '../lib/imagenesCarta';

type WebPayment = 'cash' | 'card' | 'qr' | 'transfer' | 'online';
interface Quote { mode: 'own' | 'uber'; distanceM: number; feeMinor: number; cashAllowed: boolean }
const KNOWN_ERRORS = [
  'PHONE_REQUIRED', 'ADDRESS_REQUIRED', 'ITEM_SOLD_OUT', 'TOO_MANY_OPEN_ORDERS', 'POLICY_NOT_ACCEPTED', 'POLICY_OUTDATED',
  'LOCATION_REQUIRED', 'CASH_NOT_ALLOWED_FAR', 'KITCHEN_CLOSED', 'OUT_OF_RANGE', 'PAYMENT_METHOD_UNAVAILABLE',
];

export const Checkout: React.FC = () => {
  const [, setLocation] = useLocation();
  const { cart, clearCart, activeCoupon, activeBranch, t, locale } = useApp();
  // Arriving from halfway down the menu: start at the first step, not at the inherited scroll position.
  React.useEffect(() => window.scrollTo({ top: 0, behavior: 'instant' }), []);

  const [orderType, setOrderType] = useState<OrderType>('dine_in');
  const [tableNumber, setTableNumber] = useState('');
  const [isTableFromQr, setIsTableFromQr] = useState(false);
  const [pickupSlot, setPickupSlot] = useState('');
  const [address, setAddress] = useState('');
  const [deliveryNotes, setDeliveryNotes] = useState('');
  const [customerNote, setCustomerNote] = useState('');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<WebPayment>('cash');
  const [location, setLocationPoint] = useState<{ lat: number; lng: number } | null>(null);
  const [quote, setQuote] = useState<Quote | null>(null);
  const [locating, setLocating] = useState(false);
  const [locationError, setLocationError] = useState<string | null>(null);
  const [policyAccepted, setPolicyAccepted] = useState(false);
  const status = useCocina();
  const cerrada = status?.kitchenOpen === false;
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [orderSuccess, setOrderSuccess] = useState<any>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);

  // Same rules as the server (which recalculates everything): fee from the server quote, no tip on the web, card adjustment.
  const isUber = orderType === 'delivery' && quote?.mode === 'uber';
  const pricingOpts = {
    branchId: activeBranch.id, currency: activeBranch.currency, lines: cart, coupon: activeCoupon, orderType,
    tipPercentOrCustom: 0, taxRate: 0, taxMode: 'inclusive' as const,
    deliveryFeeMinor: orderType === 'delivery' ? quote?.feeMinor ?? 0 : 0,
  };
  const basePricing = computePricing(pricingOpts);
  const pricing = paymentMethod === 'card' || paymentMethod === 'online'
    ? computePricing({ ...pricingOpts, serviceChargeMinor: cardAdjustmentMinor(basePricing.totalMinor - basePricing.tipMinor) })
    : basePricing;

  if (cart.length === 0 && !orderSuccess) {
    return (
      <div className="enso en-washi en-ped en-pago">
        <CabeceraEnso />
        <div className="en-p-vacio">
          <img src={ENSO.tinta.srcPeq} width={ENSO.tinta.w} height={ENSO.tinta.h} alt="" />
          <h1 className="en-disp">{t('cart.empty')}</h1>
          <Link href="/menu" className="en-btn en-btn-tinta">
            {t('home.exploreMenu')}
          </Link>
        </div>
      </div>
    );
  }

  const askLocation = () => {
    if (!navigator.geolocation) {
      setLocationError(t('checkout.locationDenied'));
      return;
    }
    setLocating(true);
    setLocationError(null);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const point = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        try {
          const res = await fetch('/api/delivery/quote', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(point) });
          const data = await res.json();
          if (!res.ok) {
            setQuote(null);
            setLocationError(t(`checkout.err_${data.error === 'OUT_OF_RANGE' ? 'OUT_OF_RANGE' : 'LOCATION_REQUIRED'}`));
          } else {
            setLocationPoint(point);
            setQuote(data.quote);
            if (!data.quote.cashAllowed && paymentMethod === 'cash') setPaymentMethod('qr');
          }
        } catch {
          setLocationError(t('errors.generic'));
        } finally {
          setLocating(false);
        }
      },
      () => {
        setLocating(false);
        setLocationError(t('checkout.locationDenied'));
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 }
    );
  };

  const handleSubmitOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError(null);
    if (orderType === 'delivery' && !location) return setSubmitError('LOCATION_REQUIRED');
    if (orderType === 'delivery' && !policyAccepted) return setSubmitError('POLICY_NOT_ACCEPTED');
    setIsSubmitting(true);

    try {
      const res = await fetch('/api/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          branchId: activeBranch.id,
          type: orderType,
          tableNumber: orderType === 'dine_in' ? tableNumber : undefined,
          paymentMethod,
          location: orderType === 'delivery' ? location : undefined,
          policyAccepted: orderType === 'delivery' ? policyAccepted : undefined,
          policyVersion: orderType === 'delivery' ? status?.policyVersion : undefined,
          guestInfo: {
            name,
            phone,
            email,
            address: orderType === 'delivery' ? address : undefined,
            deliveryInstructions: orderType === 'delivery' ? deliveryNotes : undefined,
            pickupSlot: orderType === 'takeaway' ? pickupSlot : undefined,
          },
          items: cart.map((ci) => ({
            menuItemId: ci.item.id,
            qty: ci.qty,
            selectedModifiers: (ci.selectedModifiers || []).map((m) => ({ id: m.id })),
          })),
          customerNote: customerNote.trim() || undefined,
          appliedCouponCode: activeCoupon?.code,
        }),
      });

      const data = await res.json();
      if (!res.ok) setSubmitError(data.error || 'generic');
      if (res.ok && data.checkoutUrl) {
        // Online payment: the order waits; the gateway's confirmation (not this page) sends it to the kitchen.
        clearCart();
        window.location.href = data.checkoutUrl;
        return;
      }
      if (res.ok && data.order) {
        clearCart();
        setOrderSuccess(data.order);
        setTimeout(() => {
          setLocation(`/order/${data.order.id}?t=${data.order.token}`);
        }, 1800);
      }
    } catch (err) {
      console.error(err);
      setSubmitError('generic');
    } finally {
      setIsSubmitting(false);
    }
  };

  const maps = activeBranch.mapsUrl || 'https://maps.app.goo.gl/oWPBRTTv9H7WweCMA';
  const paso = (n: number, titulo: string) => (
    <>
      <legend className="sr-only">{titulo}</legend>
      <h2 className="en-disp en-p-paso-t" aria-hidden="true">
        <span>{n}</span> · {titulo}
      </h2>
    </>
  );
  const error = (texto: string) => (
    <p role="alert" className="en-p-error">
      <CircleAlert size={16} aria-hidden="true" />
      {texto}
    </p>
  );

  return (
    <div className="enso en-washi en-ped en-pago">
      <CabeceraEnso />
      {orderSuccess && (
        <div className="en-p-listo">
          <div role="status">
            <Check size={32} strokeWidth={1.5} aria-hidden="true" />
            <h2 className="en-disp">{t('checkout.confirmedTitle')}</h2>
            <p className="en-num-t">{t('order.orderNumber', { number: orderSuccess.orderNumber })}</p>
            <p className="en-p-nota">{t('checkout.confirmedHint')}</p>
          </div>
        </div>
      )}

      <div className="en-m-cont">
        <div className="en-p-intro">
          <h1 className="en-disp en-minus en-p-h1">{t('checkout.title')}</h1>
          <p>{t('checkout.subtitle')}</p>
          {cerrada && (
            <div role="status" className="en-m-descansa">
              <p className="en-disp">{t('cocina.restingTitle')}</p>
              <p>{t('cocina.restingBody')}</p>
              {status?.kitchenNote && <p>{status.kitchenNote}</p>}
              <a href={maps} target="_blank" rel="noopener" className="en-btn">
                {t('home.rhythmCta')}
                <span className="sr-only"> {t('portada.nuevaPestana')}</span>
              </a>
            </div>
          )}
        </div>

        <form onSubmit={handleSubmitOrder} className="en-p-rejilla">
          <div>
            {/* 1. How the order reaches you */}
            <fieldset className="en-p-paso">
              {paso(1, t('checkout.orderType'))}
              <div className="en-p-ops en-p-ops-3">
                {[
                  { id: 'dine_in', label: t('checkout.dineIn'), icon: Utensils },
                  { id: 'takeaway', label: t('checkout.takeaway'), icon: ShoppingBag },
                  { id: 'delivery', label: t('checkout.delivery'), icon: Truck },
                ].map(({ id, label, icon: Icon }) => (
                  <label key={id} className="en-p-op">
                    <input type="radio" name="tipo" value={id} checked={orderType === id} onChange={() => setOrderType(id as OrderType)} className="sr-only" />
                    <Icon size={20} strokeWidth={1.5} aria-hidden="true" />
                    {label}
                  </label>
                ))}
              </div>

              {orderType === 'dine_in' && (
                <div className="en-p-extra">
                  <div className="en-p-campo">
                    <label htmlFor="pago-mesa">{t('checkout.tableNumber')}</label>
                    <input
                      id="pago-mesa"
                      name="mesa"
                      type="text"
                      inputMode="numeric"
                      autoComplete="off"
                      value={tableNumber}
                      onChange={(e) => {
                        setTableNumber(e.target.value);
                        setIsTableFromQr(false);
                      }}
                      className="en-m-campo en-p-mesa"
                    />
                    {isTableFromQr && <p className="en-p-nota">{t('checkout.tableDetected', { table: tableNumber })}</p>}
                  </div>
                </div>
              )}

              {orderType === 'delivery' && (
                <div className="en-p-extra">
                  <div>
                    <button type="button" onClick={askLocation} disabled={locating} className="en-btn">
                      <LocateFixed size={18} strokeWidth={1.5} aria-hidden="true" /> {locating ? t('checkout.locating') : t('checkout.shareLocation')}
                    </button>
                    <div aria-live="polite" className="mt-3">
                      {quote && (
                        <p>
                          {quote.mode === 'own'
                            ? t('checkout.quoteOwn', { m: quote.distanceM.toLocaleString('es-CO') })
                            : t('checkout.quoteUber', { km: (quote.distanceM / 1000).toLocaleString('es-CO', { maximumFractionDigits: 1 }) })}
                        </p>
                      )}
                      {locationError && error(locationError)}
                    </div>
                    <p className="en-p-nota">{t('checkout.locationPrivacy')}</p>
                  </div>
                  <div className="en-p-campo">
                    <label htmlFor="pago-direccion">{t('checkout.deliveryAddress')}</label>
                    <input id="pago-direccion" name="direccion" type="text" required autoComplete="street-address" value={address} onChange={(e) => setAddress(e.target.value)} className="en-m-campo" />
                  </div>
                  <div className="en-p-campo">
                    <label htmlFor="pago-indicaciones">{t('checkout.deliveryInstructions')}</label>
                    <input id="pago-indicaciones" name="indicaciones" type="text" autoComplete="off" value={deliveryNotes} onChange={(e) => setDeliveryNotes(e.target.value)} className="en-m-campo" />
                  </div>
                  <p className="en-p-cita">
                    {t('checkout.deliveryPolicy')} {t('checkout.pointNote')}
                  </p>
                  <div>
                    <label className="en-p-acepto">
                      <input type="checkbox" name="politica" checked={policyAccepted} onChange={(e) => setPolicyAccepted(e.target.checked)} />
                      <span>{t('checkout.policyAccept')}</span>
                    </label>
                    <Link href="/tiempos-humanos" target="_blank" className="en-p-enlace">
                      {t('checkout.policyLink')}
                      <span className="sr-only"> {t('portada.nuevaPestana')}</span>
                    </Link>
                  </div>
                </div>
              )}
            </fieldset>

            {/* 2. Contact */}
            <fieldset className="en-p-paso">
              {paso(2, t('checkout.contact'))}
              <div className="en-p-extra en-p-datos mt-0!">
                <div className="en-p-campo">
                  <label htmlFor="pago-nombre">{t('checkout.name')}</label>
                  <input id="pago-nombre" name="name" type="text" required autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} className="en-m-campo" />
                </div>
                <div className="en-p-campo">
                  <label htmlFor="pago-telefono">{t('checkout.phone')}</label>
                  <input id="pago-telefono" name="tel" type="tel" inputMode="tel" required autoComplete="tel" value={phone} onChange={(e) => setPhone(e.target.value)} className="en-m-campo" />
                </div>
                <div className="en-p-campo en-p-todo">
                  <label htmlFor="pago-correo">{t('checkout.email')}</label>
                  <input id="pago-correo" name="email" type="email" autoComplete="email" spellCheck={false} value={email} onChange={(e) => setEmail(e.target.value)} className="en-m-campo" />
                </div>
                <div className="en-p-campo en-p-todo">
                  <label htmlFor="pago-nota">{t('checkout.notes')}</label>
                  <textarea id="pago-nota" name="nota" rows={3} maxLength={300} autoComplete="off" aria-describedby="pago-nota-ayuda" value={customerNote} onChange={(e) => setCustomerNote(e.target.value)} className="en-m-campo" />
                  <p id="pago-nota-ayuda" className="en-p-nota">
                    {t('checkout.notesHint')}
                  </p>
                </div>
              </div>
            </fieldset>

            {/* 3. Payment */}
            <fieldset className="en-p-paso">
              {paso(3, t('checkout.paymentMethod'))}
              <div className="en-p-ops en-p-ops-2">
                {([
                  { id: 'cash', icon: Banknote },
                  { id: 'card', icon: CreditCard },
                  { id: 'qr', icon: QrCode },
                  { id: 'transfer', icon: Landmark },
                  ...(status?.onlinePayments ? [{ id: 'online', icon: Globe }] : []),
                ] as { id: WebPayment; icon: typeof Banknote }[]).map(({ id, icon: Icon }) => (
                  <label key={id} className="en-p-op">
                    <input type="radio" name="pago" value={id} checked={paymentMethod === id} disabled={id === 'cash' && isUber} onChange={() => setPaymentMethod(id)} className="sr-only" />
                    <Icon size={20} strokeWidth={1.5} aria-hidden="true" />
                    <span>
                      {t(`checkout.pay_${id}`)}
                      <small>{t(`checkout.pay_${id}_hint`)}</small>
                    </span>
                  </label>
                ))}
              </div>
              {isUber && <p className="mt-3!">{t('checkout.cashNotFar')}</p>}
              <p className="en-p-nota mt-3!">{t('checkout.paymentPending')}</p>
            </fieldset>
          </div>

          {/* Summary */}
          <aside aria-labelledby="resumen-titulo" className="en-p-resumen">
            <h2 id="resumen-titulo" className="en-disp en-minus">
              {t('checkout.summary')}
            </h2>
            <ul>
              {pricing.lines.map((l, i) => (
                <li key={i} className="en-p-linea">
                  <div className="en-p-linea-cab">
                    <span className="en-disp en-minus en-p-nombre">
                      {l.qty} × {l.name}
                    </span>
                    <Price linterna amountMinor={l.netSubtotalMinor} className="en-m-precio" />
                  </div>
                  {!!l.selectedModifiers?.length && <p className="en-p-nota">{optionsText(l.selectedModifiers, locale)}</p>}
                  {l.totalDiscountMinor > 0 && (
                    <p className="en-p-nota">
                      {t('cart.savings')}: −<Price linterna amountMinor={l.totalDiscountMinor} />
                    </p>
                  )}
                </li>
              ))}
            </ul>

            <dl className="en-p-cuenta">
              <div>
                <dt>{t('cart.subtotal')}</dt>
                <dd>
                  <Price linterna amountMinor={pricing.grossSubtotalMinor} />
                </dd>
              </div>
              {pricing.totalDiscountMinor > 0 && (
                <div>
                  <dt>{t('cart.discount')}</dt>
                  <dd>
                    −<Price linterna amountMinor={pricing.totalDiscountMinor} />
                  </dd>
                </div>
              )}
              {orderType === 'delivery' && quote && (
                <div>
                  <dt>{isUber ? t('checkout.uberFeeRow') : t('cart.deliveryFee')}</dt>
                  <dd>{isUber ? t('checkout.uberFeeValue') : <Price linterna amountMinor={pricing.deliveryFeeMinor} />}</dd>
                </div>
              )}
              {pricing.tipMinor > 0 && (
                <div>
                  <dt>{t('cart.tip')} (10 %)</dt>
                  <dd>
                    <Price linterna amountMinor={pricing.tipMinor} />
                  </dd>
                </div>
              )}
              {pricing.serviceChargeMinor > 0 && (
                <div>
                  <dt>{t('checkout.cardAdjustment')}</dt>
                  <dd>
                    <Price linterna amountMinor={pricing.serviceChargeMinor} />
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

            {submitError && error(KNOWN_ERRORS.includes(submitError) ? t(`checkout.err_${submitError}`) : t('errors.generic'))}
            {cerrada ? (
              <p>{t('cocina.restingTitle')}</p>
            ) : (
              <button type="submit" disabled={isSubmitting} className="en-btn en-btn-tinta en-p-ancho">
                {isSubmitting ? t('checkout.processing') : t('checkout.placeOrder')}
              </button>
            )}
          </aside>
        </form>
      </div>
    </div>
  );
};
