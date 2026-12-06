import React, { useState } from 'react';
import { Link, useLocation } from 'wouter';
import { useApp } from '../context/AppContext';
import { Price } from '../components/Price';
import { OrderType } from '../lib/types';
import { computePricing } from '../lib/pricing';
import { cardAdjustmentMinor } from '../lib/business';
import { useRestaurantStatus } from '../lib/useRestaurantStatus';
import {
  Utensils,
  ShoppingBag,
  Truck,
  CreditCard,
  Banknote,
  CheckCircle2,
  Clock,
  MapPin,
  Sparkles,
  QrCode,
  Landmark,
  LocateFixed,
  PauseCircle,
  Globe,
} from 'lucide-react';

type WebPayment = 'cash' | 'card' | 'qr' | 'transfer' | 'online';
interface Quote { mode: 'own' | 'uber'; distanceM: number; feeMinor: number; cashAllowed: boolean }
const KNOWN_ERRORS = [
  'PHONE_REQUIRED', 'ADDRESS_REQUIRED', 'ITEM_SOLD_OUT', 'TOO_MANY_OPEN_ORDERS', 'POLICY_NOT_ACCEPTED', 'POLICY_OUTDATED',
  'LOCATION_REQUIRED', 'CASH_NOT_ALLOWED_FAR', 'KITCHEN_CLOSED', 'OUT_OF_RANGE', 'PAYMENT_METHOD_UNAVAILABLE',
];

export const Checkout: React.FC = () => {
  const [, setLocation] = useLocation();
  const { cart, clearCart, activeCoupon, activeBranch, t } = useApp();

  const [orderType, setOrderType] = useState<OrderType>('dine_in');
  const [tableNumber, setTableNumber] = useState('');
  const [isTableFromQr, setIsTableFromQr] = useState(false);
  const [pickupSlot, setPickupSlot] = useState('');
  const [address, setAddress] = useState('');
  const [deliveryNotes, setDeliveryNotes] = useState('');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<WebPayment>('cash');
  const [location, setLocationPoint] = useState<{ lat: number; lng: number } | null>(null);
  const [quote, setQuote] = useState<Quote | null>(null);
  const [locating, setLocating] = useState(false);
  const [locationError, setLocationError] = useState<string | null>(null);
  const [policyAccepted, setPolicyAccepted] = useState(false);
  const status = useRestaurantStatus();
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
      <div className="max-w-md mx-auto py-24 px-4 text-center space-y-4">
        <ShoppingBag size={48} className="mx-auto text-[rgb(var(--muted))]" />
        <h2 className="font-display text-xl font-bold">{t('cart.empty')}</h2>
        <button
          onClick={() => setLocation('/menu')}
          className="px-6 py-2.5 bg-[rgb(var(--primary))] text-[rgb(var(--on-primary))] font-bold text-xs rounded-xl"
        >
          {t('home.exploreMenu')}
        </button>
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

  return (
    <div className="max-w-4xl mx-auto px-4 py-8 pb-24 space-y-8">
      {/* Hanko Stamp Celebration Overlay upon order placement (§6.4) */}
      {orderSuccess && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-4">
          <div className="text-center space-y-4 animate-[scale-in_0.3s_ease-out]">
            {/* Hanko Seal Stamp Graphic */}
            <div className="w-28 h-28 rounded-full border-4 border-[rgb(var(--accent))] mx-auto flex flex-col items-center justify-center p-2 text-[rgb(var(--accent))] shadow-[0_0_30px_rgba(230,57,70,0.5)] rotate-[-12deg]">
              <span className="font-display font-black text-xl tracking-widest">カオナシ</span>
              <span className="text-[10px] uppercase font-bold tracking-widest">♨</span>
            </div>
            <h3 className="font-display text-2xl font-bold text-[rgb(var(--text))]">{t('checkout.confirmedTitle')}</h3>
            <p className="text-sm text-[rgb(var(--muted))]">
              {t('order.orderNumber', { number: orderSuccess.orderNumber })}
            </p>
            <p className="text-xs text-[rgb(var(--primary))] animate-pulse">{t('checkout.confirmedHint')}</p>
          </div>
        </div>
      )}

      <div className="border-b border-white/5 pb-4">
        <h1 className="font-display text-2xl font-bold text-[rgb(var(--text))]">{t('checkout.title')}</h1>
        <p className="text-xs text-[rgb(var(--muted))]">{t('checkout.subtitle')}</p>
      </div>

      {status && !status.kitchenOpen && (
        <div className="card-lacquer rounded-2xl p-4 flex items-start gap-3 border border-[rgb(var(--accent))]/30">
          <PauseCircle size={18} className="text-[rgb(var(--accent))] shrink-0 mt-0.5" />
          <p className="text-xs leading-relaxed">{status.kitchenNote || t('checkout.kitchenClosed')}</p>
        </div>
      )}

      <form onSubmit={handleSubmitOrder} className="grid grid-cols-1 md:grid-cols-3 gap-8">
        {/* Left Form Columns */}
        <div className="md:col-span-2 space-y-6">
          {/* 1. Fulfillment Selection */}
          <div className="bg-[rgb(var(--surface))] border border-white/5 rounded-2xl p-5 space-y-4">
            <h3 className="font-display text-sm font-bold text-[rgb(var(--text))] uppercase tracking-wider flex items-center gap-2">
              <span className="w-5 h-5 rounded-full bg-[rgb(var(--primary))] text-[rgb(var(--on-primary))] flex items-center justify-center text-xs">
                1
              </span>
              {t('checkout.orderType')}
            </h3>

            <div className="grid grid-cols-3 gap-3">
              {[
                { id: 'dine_in', label: t('checkout.dineIn'), icon: Utensils },
                { id: 'takeaway', label: t('checkout.takeaway'), icon: ShoppingBag },
                { id: 'delivery', label: t('checkout.delivery'), icon: Truck },
              ].map((opt) => {
                const Icon = opt.icon;
                const isSelected = orderType === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setOrderType(opt.id as OrderType)}
                    className={`p-3 rounded-xl border text-center flex flex-col items-center gap-2 transition-all ${
                      isSelected
                        ? 'border-[rgb(var(--primary))] bg-[rgb(var(--primary))]/10 text-[rgb(var(--primary))] font-bold shadow'
                        : 'border-white/5 bg-[rgb(var(--background))] text-[rgb(var(--muted))] hover:text-white'
                    }`}
                  >
                    <Icon size={20} />
                    <span className="text-xs">{opt.label}</span>
                  </button>
                );
              })}
            </div>

            {/* Contextual fields for Order Type */}
            {orderType === 'dine_in' && (
              <div className="pt-2 border-t border-white/5 space-y-2">
                <label className="text-xs text-[rgb(var(--muted))]">{t('checkout.tableNumber')}</label>
                <div className="flex gap-2 items-center">
                  <input
                    type="text"
                    value={tableNumber}
                    onChange={(e) => {
                      setTableNumber(e.target.value);
                      setIsTableFromQr(false);
                    }}
                    className="w-24 bg-[rgb(var(--background))] border border-white/10 rounded-lg px-3 py-2 text-sm font-mono font-bold"
                  />
                  {isTableFromQr && (
                    <span className="text-xs text-emerald-400 flex items-center gap-1">
                      <CheckCircle2 size={14} /> {t('checkout.tableDetected', { table: tableNumber })}
                    </span>
                  )}
                </div>
              </div>
            )}

            {orderType === 'delivery' && (
              <div className="pt-2 border-t border-white/5 space-y-3">
                <div className="space-y-2">
                  <button
                    type="button"
                    onClick={askLocation}
                    disabled={locating}
                    className="w-full sm:w-auto px-4 py-2.5 rounded-xl border border-[rgb(var(--primary))]/40 text-[rgb(var(--primary))] text-xs font-bold inline-flex items-center justify-center gap-2 disabled:opacity-50"
                  >
                    <LocateFixed size={14} /> {locating ? t('checkout.locating') : t('checkout.shareLocation')}
                  </button>
                  {quote && (
                    <p className="text-[11px] leading-relaxed text-[rgb(var(--text))] bg-[rgb(var(--background))] border border-[rgb(var(--primary))]/20 rounded-lg p-3">
                      {quote.mode === 'own'
                        ? t('checkout.quoteOwn', { m: quote.distanceM.toLocaleString('es-CO') })
                        : t('checkout.quoteUber', { km: (quote.distanceM / 1000).toLocaleString('es-CO', { maximumFractionDigits: 1 }) })}
                    </p>
                  )}
                  {locationError && <p className="text-[11px] text-[rgb(var(--accent))]">{locationError}</p>}
                  <p className="text-[10px] text-[rgb(var(--muted))]">{t('checkout.locationPrivacy')}</p>
                </div>
                <div>
                  <label className="text-xs text-[rgb(var(--muted))]">{t('checkout.deliveryAddress')}</label>
                  <input
                    type="text"
                    required
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    className="w-full bg-[rgb(var(--background))] border border-white/10 rounded-lg px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="text-xs text-[rgb(var(--muted))]">{t('checkout.deliveryInstructions')}</label>
                  <input
                    type="text"
                    value={deliveryNotes}
                    onChange={(e) => setDeliveryNotes(e.target.value)}
                    className="w-full bg-[rgb(var(--background))] border border-white/10 rounded-lg px-3 py-2 text-xs"
                  />
                </div>
                <p className="text-[11px] leading-relaxed text-[rgb(var(--muted))] bg-[rgb(var(--background))] border border-[rgb(var(--primary))]/15 rounded-lg p-3">
                  {t('checkout.deliveryPolicy')} {t('checkout.pointNote')}
                </p>
                <label className="flex items-start gap-2 text-xs cursor-pointer">
                  <input type="checkbox" checked={policyAccepted} onChange={(e) => setPolicyAccepted(e.target.checked)} className="mt-0.5 accent-[rgb(var(--primary))]" />
                  <span>
                    {t('checkout.policyAccept')}{' '}
                    <Link href="/tiempos-humanos" className="text-[rgb(var(--primary))] underline" target="_blank">
                      {t('checkout.policyLink')}
                    </Link>
                  </span>
                </label>
              </div>
            )}
          </div>

          {/* 2. Guest Information */}
          <div className="bg-[rgb(var(--surface))] border border-white/5 rounded-2xl p-5 space-y-4">
            <h3 className="font-display text-sm font-bold text-[rgb(var(--text))] uppercase tracking-wider flex items-center gap-2">
              <span className="w-5 h-5 rounded-full bg-[rgb(var(--primary))] text-[rgb(var(--on-primary))] flex items-center justify-center text-xs">
                2
              </span>
              {t('checkout.contact')}
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-xs text-[rgb(var(--muted))]">{t('checkout.name')}</label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full bg-[rgb(var(--background))] border border-white/10 rounded-lg px-3 py-2 text-xs focus:outline-none"
                />
              </div>

              <div>
                <label className="text-xs text-[rgb(var(--muted))]">{t('checkout.phone')}</label>
                <input
                  type="tel"
                  required
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="w-full bg-[rgb(var(--background))] border border-white/10 rounded-lg px-3 py-2 text-xs focus:outline-none"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="text-xs text-[rgb(var(--muted))]">{t('checkout.email')}</label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full bg-[rgb(var(--background))] border border-white/10 rounded-lg px-3 py-2 text-xs focus:outline-none"
                />
              </div>
            </div>
          </div>

          {/* 3. Payment Method */}
          <div className="bg-[rgb(var(--surface))] border border-white/5 rounded-2xl p-5 space-y-4">
            <h3 className="font-display text-sm font-bold text-[rgb(var(--text))] uppercase tracking-wider flex items-center gap-2">
              <span className="w-5 h-5 rounded-full bg-[rgb(var(--primary))] text-[rgb(var(--on-primary))] flex items-center justify-center text-xs">
                3
              </span>
              {t('checkout.paymentMethod')}
            </h3>

            <div className="grid grid-cols-2 gap-3">
              {([
                { id: 'cash', icon: Banknote },
                { id: 'card', icon: CreditCard },
                { id: 'qr', icon: QrCode },
                { id: 'transfer', icon: Landmark },
                ...(status?.onlinePayments ? [{ id: 'online', icon: Globe }] : []),
              ] as { id: WebPayment; icon: typeof Banknote }[]).map(({ id, icon: Icon }) => {
                const disabled = id === 'cash' && isUber;
                const selected = paymentMethod === id;
                return (
                  <button
                    key={id}
                    type="button"
                    disabled={disabled}
                    onClick={() => setPaymentMethod(id)}
                    className={`p-3 rounded-xl border text-left flex items-start gap-3 transition-all disabled:opacity-40 ${
                      selected
                        ? 'border-[rgb(var(--primary))] bg-[rgb(var(--primary))]/10 text-[rgb(var(--primary))]'
                        : 'border-white/5 bg-[rgb(var(--background))] text-[rgb(var(--muted))]'
                    }`}
                  >
                    <Icon size={20} className="mt-0.5 shrink-0" />
                    <div>
                      <div className="text-xs font-bold text-[rgb(var(--text))]">{t(`checkout.pay_${id}`)}</div>
                      <div className="text-[10px] text-[rgb(var(--muted))]">{t(`checkout.pay_${id}_hint`)}</div>
                    </div>
                  </button>
                );
              })}
            </div>
            {isUber && <p className="text-[11px] text-[rgb(var(--muted))]">{t('checkout.cashNotFar')}</p>}
            <p className="text-[11px] text-[rgb(var(--muted))]">{t('checkout.paymentPending')}</p>
          </div>
        </div>

        {/* Right Summary Column */}
        <div className="space-y-6">
          <div className="bg-[rgb(var(--surface))] border border-white/5 rounded-2xl p-5 space-y-4 sticky top-24">
            <h3 className="font-display text-sm font-bold text-[rgb(var(--text))] uppercase tracking-wider">
              {t('checkout.summary')}
            </h3>

            <div className="space-y-2 max-h-60 overflow-y-auto divide-y divide-white/5 text-xs">
              {pricing.lines.map((l, i) => (
                <div key={i} className="pt-2 first:pt-0 flex justify-between items-start">
                  <div>
                    <span className="font-medium text-[rgb(var(--text))]">
                      {l.qty}x {l.name}
                    </span>
                    {l.selectedModifiers && l.selectedModifiers.length > 0 && (
                      <span className="block text-[10px] text-[rgb(var(--muted))]">{l.selectedModifiers.map((m) => m.name).join(' · ')}</span>
                    )}
                    {l.totalDiscountMinor > 0 && (
                      <span className="block text-[10px] text-[rgb(var(--primary))]">
                        {t('cart.savings')}: -<Price amountMinor={l.totalDiscountMinor} />
                      </span>
                    )}
                  </div>
                  <Price amountMinor={l.netSubtotalMinor} />
                </div>
              ))}
            </div>

            {/* Calculations Breakdown */}
            <div className="pt-4 border-t border-white/10 space-y-2 text-xs">
              <div className="flex justify-between text-[rgb(var(--muted))]">
                <span>{t('cart.subtotal')}</span>
                <Price amountMinor={pricing.grossSubtotalMinor} />
              </div>

              {pricing.totalDiscountMinor > 0 && (
                <div className="flex justify-between text-[rgb(var(--primary))] font-semibold">
                  <span>{t('cart.discount')}</span>
                  <span>-<Price amountMinor={pricing.totalDiscountMinor} /></span>
                </div>
              )}

              {orderType === 'delivery' && quote && (
                <div className="flex justify-between text-[rgb(var(--muted))]">
                  <span>{isUber ? t('checkout.uberFeeRow') : t('cart.deliveryFee')}</span>
                  {isUber ? <span>{t('checkout.uberFeeValue')}</span> : <Price amountMinor={pricing.deliveryFeeMinor} />}
                </div>
              )}

              {pricing.tipMinor > 0 && (
                <div className="flex justify-between text-[rgb(var(--muted))]">
                  <span>{t('cart.tip')} (10 %)</span>
                  <Price amountMinor={pricing.tipMinor} />
                </div>
              )}

              {pricing.serviceChargeMinor > 0 && (
                <div className="flex justify-between text-[rgb(var(--muted))]">
                  <span>{t('checkout.cardAdjustment')}</span>
                  <Price amountMinor={pricing.serviceChargeMinor} />
                </div>
              )}


              <div className="pt-2 border-t border-white/10 flex justify-between text-base font-bold text-[rgb(var(--text))]">
                <span>{t('cart.total')}</span>
                <Price amountMinor={pricing.totalMinor} />
              </div>
            </div>

            {submitError && (
              <p className="text-[11px] text-[rgb(var(--accent))]">{KNOWN_ERRORS.includes(submitError) ? t(`checkout.err_${submitError}`) : t('errors.generic')}</p>
            )}
            <button
              type="submit"
              disabled={isSubmitting || (status !== null && !status.kitchenOpen)}
              className="w-full py-3.5 bg-[rgb(var(--primary))] hover:bg-opacity-90 text-[rgb(var(--on-primary))] font-bold text-sm rounded-xl transition-all shadow-lg flex items-center justify-center gap-2 disabled:opacity-50"
            >
              <Sparkles size={16} />
              <span>{isSubmitting ? t('checkout.processing') : t('checkout.placeOrder')}</span>
            </button>
          </div>
        </div>
      </form>
    </div>
  );
};
