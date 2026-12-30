import React, { useState } from 'react';
import { Link, useLocation } from 'wouter';
import { useApp } from '../context/AppContext';
import { optionsText } from '../lib/modifiers';
import { Price } from '../components/Price';
import { OrderType } from '../lib/types';
import { computePricing } from '../lib/pricing';
import { cardAdjustmentMinor } from '../lib/business';
import { Utensils, ShoppingBag, Truck, CreditCard, Banknote, CheckCircle2, QrCode, Landmark, LocateFixed, Globe, ArrowRight } from 'lucide-react';
import { useCocina } from '../components/SitioCliente';
import { CocinaDescansa } from '../components/CocinaDescansa';
import { botonPrincipal, botonSecundario, campo, etiqueta, hoja, EncabezadoPagina, Mensaje } from '../components/linterna';

type WebPayment = 'cash' | 'card' | 'qr' | 'transfer' | 'online';
interface Quote { mode: 'own' | 'uber'; distanceM: number; feeMinor: number; cashAllowed: boolean }
const KNOWN_ERRORS = [
  'PHONE_REQUIRED', 'ADDRESS_REQUIRED', 'ITEM_SOLD_OUT', 'TOO_MANY_OPEN_ORDERS', 'POLICY_NOT_ACCEPTED', 'POLICY_OUTDATED',
  'LOCATION_REQUIRED', 'CASH_NOT_ALLOWED_FAR', 'KITCHEN_CLOSED', 'OUT_OF_RANGE', 'PAYMENT_METHOD_UNAVAILABLE',
];

export const Checkout: React.FC = () => {
  const [, setLocation] = useLocation();
  const { cart, clearCart, activeCoupon, activeBranch, t, locale } = useApp();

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
      <div className="max-w-md mx-auto py-seccion px-margen text-center space-y-5">
        <ShoppingBag size={40} className="mx-auto" aria-hidden="true" />
        <h1 className="font-titulo font-semibold text-seccion text-balance">{t('cart.empty')}</h1>
        <Link href="/menu" className={botonPrincipal}>
          {t('home.exploreMenu')}
        </Link>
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
    } finally {
      setIsSubmitting(false);
    }
  };

  const tituloSeccion = 'font-titulo font-semibold text-plato mb-4';
  const tarjetaOpcion = (on: boolean) =>
    `flex items-start gap-3 p-4 min-h-toque rounded-hoja cursor-pointer has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-foco has-[:focus-visible]:outline-offset-2 has-[:disabled]:opacity-60 has-[:disabled]:cursor-not-allowed ${
      on ? 'border-2 border-indicador bg-superficie-alta' : 'border border-borde hover:bg-superficie-alta'
    }`;

  return (
    <div className="max-w-5xl mx-auto px-margen pt-bloque lg:pt-seccion pb-seccion space-y-bloque">
      {orderSuccess && (
        <div className="fixed inset-0 z-50 bg-fondo/90 backdrop-blur-sm flex items-center justify-center p-margen">
          <div role="status" className={`${hoja} shadow-hoja max-w-sm w-full p-8 text-center space-y-4`}>
            <CheckCircle2 size={44} className="mx-auto text-exito" aria-hidden="true" />
            <h2 className="font-titulo font-semibold text-seccion text-balance">{t('checkout.confirmedTitle')}</h2>
            <p className="font-bold">{t('order.orderNumber', { number: orderSuccess.orderNumber })}</p>
            <p>{t('checkout.confirmedHint')}</p>
          </div>
        </div>
      )}

      <EncabezadoPagina kanji="お会計" titulo={t('checkout.title')}>
        <p>{t('checkout.subtitle')}</p>
      </EncabezadoPagina>

      <CocinaDescansa className="max-w-2xl" />

      <form onSubmit={handleSubmitOrder} className="grid gap-bloque lg:grid-cols-[1fr_22rem] lg:items-start">
        <div className="space-y-bloque">
          {/* 1. How the order reaches you */}
          <fieldset className={`${hoja} p-5 sm:p-6`}>
            <legend className="sr-only">{t('checkout.orderType')}</legend>
            <h2 className={tituloSeccion} aria-hidden="true">
              1 · {t('checkout.orderType')}
            </h2>
            <div className="grid gap-3 sm:grid-cols-3">
              {[
                { id: 'dine_in', label: t('checkout.dineIn'), icon: Utensils },
                { id: 'takeaway', label: t('checkout.takeaway'), icon: ShoppingBag },
                { id: 'delivery', label: t('checkout.delivery'), icon: Truck },
              ].map(({ id, label, icon: Icon }) => {
                const on = orderType === id;
                return (
                  <label key={id} className={`${tarjetaOpcion(on)} items-center`}>
                    <input type="radio" name="tipo" value={id} checked={on} onChange={() => setOrderType(id as OrderType)} className="sr-only" />
                    <Icon size={22} aria-hidden="true" />
                    <span className={on ? 'font-bold' : ''}>{label}</span>
                  </label>
                );
              })}
            </div>

            {orderType === 'dine_in' && (
              <div className="mt-5 pt-5 border-t border-divisor">
                <label htmlFor="pago-mesa" className={etiqueta}>
                  {t('checkout.tableNumber')}
                </label>
                <div className="flex flex-wrap gap-3 items-center">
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
                    className={`${campo} max-w-[8rem] font-bold tabular-nums`}
                  />
                  {isTableFromQr && (
                    <span className="inline-flex items-center gap-1 font-bold text-exito">
                      <CheckCircle2 size={18} aria-hidden="true" /> {t('checkout.tableDetected', { table: tableNumber })}
                    </span>
                  )}
                </div>
              </div>
            )}

            {orderType === 'delivery' && (
              <div className="mt-5 pt-5 border-t border-divisor space-y-5">
                <div className="space-y-2">
                  <button type="button" onClick={askLocation} disabled={locating} className={botonSecundario}>
                    <LocateFixed size={18} aria-hidden="true" /> {locating ? t('checkout.locating') : t('checkout.shareLocation')}
                  </button>
                  <div aria-live="polite">
                    {quote && (
                      <p className="bg-superficie-alta rounded-campo p-3">
                        {quote.mode === 'own'
                          ? t('checkout.quoteOwn', { m: quote.distanceM.toLocaleString('es-CO') })
                          : t('checkout.quoteUber', { km: (quote.distanceM / 1000).toLocaleString('es-CO', { maximumFractionDigits: 1 }) })}
                      </p>
                    )}
                    {locationError && <Mensaje tipo="error">{locationError}</Mensaje>}
                  </div>
                  <p className="text-nota">{t('checkout.locationPrivacy')}</p>
                </div>
                <div>
                  <label htmlFor="pago-direccion" className={etiqueta}>
                    {t('checkout.deliveryAddress')}
                  </label>
                  <input id="pago-direccion" name="direccion" type="text" required autoComplete="street-address" value={address} onChange={(e) => setAddress(e.target.value)} className={campo} />
                </div>
                <div>
                  <label htmlFor="pago-indicaciones" className={etiqueta}>
                    {t('checkout.deliveryInstructions')}
                  </label>
                  <input id="pago-indicaciones" name="indicaciones" type="text" autoComplete="off" value={deliveryNotes} onChange={(e) => setDeliveryNotes(e.target.value)} className={campo} />
                </div>
                <p className="border-l-2 border-borde pl-3 max-w-[65ch]">
                  {t('checkout.deliveryPolicy')} {t('checkout.pointNote')}
                </p>
                <label className="flex items-start gap-3 cursor-pointer min-h-toque">
                  <input type="checkbox" name="politica" checked={policyAccepted} onChange={(e) => setPolicyAccepted(e.target.checked)} className="mt-1 size-5 shrink-0 accent-acento foco-linterna" />
                  <span>
                    {t('checkout.policyAccept')}{' '}
                    <Link href="/tiempos-humanos" target="_blank" className="font-bold underline underline-offset-4 foco-linterna">
                      {t('checkout.policyLink')}
                    </Link>
                  </span>
                </label>
              </div>
            )}
          </fieldset>

          {/* 2. Contact */}
          <fieldset className={`${hoja} p-5 sm:p-6`}>
            <legend className="sr-only">{t('checkout.contact')}</legend>
            <h2 className={tituloSeccion} aria-hidden="true">
              2 · {t('checkout.contact')}
            </h2>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="pago-nombre" className={etiqueta}>
                  {t('checkout.name')}
                </label>
                <input id="pago-nombre" name="name" type="text" required autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} className={campo} />
              </div>
              <div>
                <label htmlFor="pago-telefono" className={etiqueta}>
                  {t('checkout.phone')}
                </label>
                <input id="pago-telefono" name="tel" type="tel" inputMode="tel" required autoComplete="tel" value={phone} onChange={(e) => setPhone(e.target.value)} className={campo} />
              </div>
              <div className="sm:col-span-2">
                <label htmlFor="pago-correo" className={etiqueta}>
                  {t('checkout.email')}
                </label>
                <input id="pago-correo" name="email" type="email" autoComplete="email" spellCheck={false} value={email} onChange={(e) => setEmail(e.target.value)} className={campo} />
              </div>
              <div className="sm:col-span-2">
                <label htmlFor="pago-nota" className={etiqueta}>
                  {t('checkout.notes')}
                </label>
                <textarea id="pago-nota" name="nota" rows={3} maxLength={300} autoComplete="off" aria-describedby="pago-nota-ayuda" value={customerNote} onChange={(e) => setCustomerNote(e.target.value)} className={campo} />
                <p id="pago-nota-ayuda" className="mt-1 text-nota">
                  {t('checkout.notesHint')}
                </p>
              </div>
            </div>
          </fieldset>

          {/* 3. Payment */}
          <fieldset className={`${hoja} p-5 sm:p-6`}>
            <legend className="sr-only">{t('checkout.paymentMethod')}</legend>
            <h2 className={tituloSeccion} aria-hidden="true">
              3 · {t('checkout.paymentMethod')}
            </h2>
            <div className="grid gap-3 sm:grid-cols-2">
              {([
                { id: 'cash', icon: Banknote },
                { id: 'card', icon: CreditCard },
                { id: 'qr', icon: QrCode },
                { id: 'transfer', icon: Landmark },
                ...(status?.onlinePayments ? [{ id: 'online', icon: Globe }] : []),
              ] as { id: WebPayment; icon: typeof Banknote }[]).map(({ id, icon: Icon }) => {
                const disabled = id === 'cash' && isUber;
                const on = paymentMethod === id;
                return (
                  <label key={id} className={tarjetaOpcion(on)}>
                    <input type="radio" name="pago" value={id} checked={on} disabled={disabled} onChange={() => setPaymentMethod(id)} className="sr-only" />
                    <Icon size={22} className="mt-0.5 shrink-0" aria-hidden="true" />
                    <span>
                      <span className="block font-bold">{t(`checkout.pay_${id}`)}</span>
                      <span className="block text-nota">{t(`checkout.pay_${id}_hint`)}</span>
                    </span>
                  </label>
                );
              })}
            </div>
            {isUber && <p className="mt-3 font-bold">{t('checkout.cashNotFar')}</p>}
            <p className="mt-3 text-nota">{t('checkout.paymentPending')}</p>
          </fieldset>
        </div>

        {/* Summary */}
        <aside aria-labelledby="resumen-titulo" className={`${hoja} p-5 sm:p-6 space-y-4 lg:sticky lg:top-24`}>
          <h2 id="resumen-titulo" className="font-titulo font-semibold text-plato">
            {t('checkout.summary')}
          </h2>

          <ul className="divide-y divide-divisor">
            {pricing.lines.map((l, i) => (
              <li key={i} className="py-3 first:pt-0 flex justify-between items-start gap-3">
                <div className="min-w-0">
                  <span className="font-bold break-words">
                    <span className="tabular-nums">{l.qty}</span> × {l.name}
                  </span>
                  {l.selectedModifiers && l.selectedModifiers.length > 0 && (
                    <span className="block text-nota break-words">{optionsText(l.selectedModifiers, locale)}</span>
                  )}
                  {l.totalDiscountMinor > 0 && (
                    <span className="block text-nota font-bold text-exito">
                      {t('cart.savings')}: −<Price linterna amountMinor={l.totalDiscountMinor} />
                    </span>
                  )}
                </div>
                <Price linterna amountMinor={l.netSubtotalMinor} className="shrink-0" />
              </li>
            ))}
          </ul>

          <dl className="pt-4 border-t border-divisor space-y-2">
            <div className="flex justify-between gap-3">
              <dt>{t('cart.subtotal')}</dt>
              <dd><Price linterna amountMinor={pricing.grossSubtotalMinor} /></dd>
            </div>
            {pricing.totalDiscountMinor > 0 && (
              <div className="flex justify-between gap-3 font-bold text-exito">
                <dt>{t('cart.discount')}</dt>
                <dd>−<Price linterna amountMinor={pricing.totalDiscountMinor} /></dd>
              </div>
            )}
            {orderType === 'delivery' && quote && (
              <div className="flex justify-between gap-3">
                <dt>{isUber ? t('checkout.uberFeeRow') : t('cart.deliveryFee')}</dt>
                <dd>{isUber ? t('checkout.uberFeeValue') : <Price linterna amountMinor={pricing.deliveryFeeMinor} />}</dd>
              </div>
            )}
            {pricing.tipMinor > 0 && (
              <div className="flex justify-between gap-3">
                <dt>{t('cart.tip')} (10 %)</dt>
                <dd><Price linterna amountMinor={pricing.tipMinor} /></dd>
              </div>
            )}
            {pricing.serviceChargeMinor > 0 && (
              <div className="flex justify-between gap-3">
                <dt>{t('checkout.cardAdjustment')}</dt>
                <dd><Price linterna amountMinor={pricing.serviceChargeMinor} /></dd>
              </div>
            )}
            <div className="pt-2 border-t border-divisor flex justify-between gap-3 text-precio font-bold">
              <dt>{t('cart.total')}</dt>
              <dd className="text-acento-texto"><Price linterna amountMinor={pricing.totalMinor} /></dd>
            </div>
          </dl>

          <div aria-live="assertive">
            {submitError && <Mensaje tipo="error">{KNOWN_ERRORS.includes(submitError) ? t(`checkout.err_${submitError}`) : t('errors.generic')}</Mensaje>}
          </div>
          {cerrada ? (
            <p className="font-bold text-center">{t('cocina.restingTitle')}</p>
          ) : (
            <button type="submit" disabled={isSubmitting} className={`${botonPrincipal} w-full`}>
              {isSubmitting ? t('checkout.processing') : t('checkout.placeOrder')}
              {!isSubmitting && <ArrowRight size={20} aria-hidden="true" />}
            </button>
          )}
        </aside>
      </form>
    </div>
  );
};
