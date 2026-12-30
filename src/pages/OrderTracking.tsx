import React, { useState, useEffect } from 'react';
import { useRoute, Link } from 'wouter';
import { useApp } from '../context/AppContext';
import { optionsText } from '../lib/modifiers';
import { Price } from '../components/Price';
import { Order, OrderStatus } from '../lib/types';
import { deliveryStage, waitSecondsLeft } from '../lib/delivery';
import { Clock, ChefHat, Search, Truck, PackageCheck, Check, ShoppingBag } from 'lucide-react';
import { botonPrincipal, botonSecundario, hoja, chip, EncabezadoPagina, Mensaje } from '../components/linterna';

export const OrderTracking: React.FC = () => {
  const [, params] = useRoute('/order/:id');
  const orderId = params?.id;
  const { t, locale } = useApp();

  const [order, setOrder] = useState<Order | null>(null);
  const [loading, setLoading] = useState(true);

  // Fetch initial order
  useEffect(() => {
    if (!orderId) return;
    fetch(`/api/orders/${orderId}?t=${encodeURIComponent(new URLSearchParams(window.location.search).get('t') || '')}`)
      .then((r) => r.json())
      .then((d) => {
        if (d.order) setOrder(d.order);
        setLoading(false);
      })
      .catch(() => setLoading(false));

    // Connect to real-time SSE stream (§0.1 item 11, §8)
    const eventSource = new EventSource(`/api/stream/orders?id=${encodeURIComponent(orderId || '')}&t=${encodeURIComponent(new URLSearchParams(window.location.search).get('t') || '')}`);
    eventSource.addEventListener('order_update', (e) => {
      try {
        const updated: Order = JSON.parse(e.data);
        if (updated.id === orderId) {
          setOrder(updated);
        }
      } catch {}
    });

    return () => {
      eventSource.close();
    };
  }, [orderId]);

  if (loading) {
    return (
      <div className="max-w-md mx-auto py-seccion px-margen text-center" role="status" aria-busy="true">
        <p className="font-bold">{t('order.loading')}</p>
      </div>
    );
  }

  if (!order) {
    return (
      <div className="max-w-md mx-auto py-seccion px-margen text-center space-y-4">
        <h1 className="font-titulo font-semibold text-seccion text-balance">{t('order.notFound')}</h1>
        <p>{t('order.notFoundBody')}</p>
        <Link href="/menu" className={botonSecundario}>
          {t('order.backToMenu')}
        </Link>
      </div>
    );
  }

  // 5-stage stepper (§6.7)
  const stages: { key: string; label: string; icon: any; done: boolean; active: boolean }[] = [
    {
      key: 'received',
      label: t('order.stageReceived'),
      icon: Clock,
      done: ['preparing', 'quality_check', 'out_for_delivery', 'ready_for_pickup', 'served', 'delivered', 'completed'].includes(order.status),
      active: order.status === 'received' || order.status === 'pending_confirmation',
    },
    {
      key: 'preparing',
      label: t('order.stagePrep'),
      icon: ChefHat,
      done: ['quality_check', 'out_for_delivery', 'ready_for_pickup', 'served', 'delivered', 'completed'].includes(order.status),
      active: order.status === 'preparing',
    },
    {
      key: 'quality_check',
      label: t('order.stageBar'),
      icon: Search,
      done: ['out_for_delivery', 'ready_for_pickup', 'served', 'delivered', 'completed'].includes(order.status),
      active: order.status === 'quality_check',
    },
    {
      key: 'out_for_delivery',
      label: order.type === 'delivery' ? t('order.stageTransit') : t('order.stageReady'),
      icon: order.type === 'delivery' ? Truck : ShoppingBag,
      done: ['served', 'delivered', 'completed'].includes(order.status),
      active: order.status === 'out_for_delivery' || order.status === 'ready_for_pickup',
    },
    {
      key: 'delivered',
      label: t('order.stageDelivered'),
      icon: PackageCheck,
      done: ['served', 'delivered', 'completed'].includes(order.status),
      active: order.status === 'served' || order.status === 'delivered' || order.status === 'completed',
    },
  ];

  return (
    <div className="max-w-2xl mx-auto px-margen pt-bloque lg:pt-seccion pb-seccion space-y-bloque">
      <EncabezadoPagina kanji="ゆっくり" titulo={t('order.title')}>
        <p className="font-bold tabular-nums" translate="no">
          {order.orderNumber}
        </p>
      </EncabezadoPagina>

      {/* Current state, announced when it changes */}
      <p aria-live="polite" className={`${hoja} p-5 flex items-center gap-3 text-precio font-bold`}>
        <span className="relative flex size-3 shrink-0" aria-hidden="true">
          <span className="absolute inset-0 rounded-full bg-acento shadow-linterna motion-safe:animate-respirar" />
        </span>
        {t(`order.st_${order.status}`)}
      </p>

      {order.status === 'awaiting_payment' && <OnlinePaymentNotice order={order} />}
      {order.type === 'delivery' && order.delivery && <DeliveryNotices order={order} />}

      <section aria-label={t('order.stepsLabel')} className={`${hoja} p-5 sm:p-6`}>
        <ol>
          {stages.map((stg, idx) => {
            const Icon = stg.done ? Check : stg.icon;
            return (
              <li key={stg.key} aria-current={stg.active ? 'step' : undefined} className="relative flex items-start gap-4 pb-6 last:pb-0">
                {idx < stages.length - 1 && (
                  <span aria-hidden="true" className={`absolute left-[1.4375rem] top-12 bottom-0 w-0.5 ${stg.done ? 'bg-borde' : 'bg-divisor'}`} />
                )}
                <span
                  aria-hidden="true"
                  className={`relative z-10 flex items-center justify-center size-12 shrink-0 rounded-pildora ${
                    stg.active ? 'border-2 border-indicador bg-superficie-alta' : stg.done ? 'border border-borde bg-superficie-alta' : 'border border-divisor'
                  }`}
                >
                  <Icon size={20} />
                </span>
                <div className="pt-3">
                  <p className={stg.active ? 'font-bold' : stg.done ? '' : 'text-nota'}>{stg.label}</p>
                  {stg.active && <p className="text-nota font-bold">{t('order.now')}</p>}
                  {stg.done && <span className="sr-only">· {t('order.done')}</span>}
                </div>
              </li>
            );
          })}
        </ol>
      </section>

      {order.type === 'delivery' && order.deliveryPin && (
        <p className={`${hoja} p-5 flex items-center gap-3`}>
          <Truck size={22} aria-hidden="true" />
          <span className="font-bold">{t('order.courierPin', { pin: order.deliveryPin })}</span>
        </p>
      )}

      <section aria-labelledby="detalle-titulo" className={`${hoja} p-5 sm:p-6`}>
        <h2 id="detalle-titulo" className="font-titulo font-semibold text-plato">
          {t('order.detail')}
        </h2>
        <ul className="mt-3 divide-y divide-divisor">
          {order.items.map((item, idx) => (
            <li key={idx} className="py-3 flex justify-between items-start gap-3">
              <div className="min-w-0">
                <span className="font-bold break-words">
                  <span className="tabular-nums">{item.qty}</span> × {item.name}
                </span>
                {!!item.selectedModifiers?.length && <span className="block text-nota break-words">{optionsText(item.selectedModifiers, locale)}</span>}
                {item.discountMinor > 0 && <span className="block text-nota font-bold text-exito">{t('order.discountApplied')}</span>}
              </div>
              <Price linterna amountMinor={item.priceMinor * item.qty - item.discountMinor} className="shrink-0" />
            </li>
          ))}
        </ul>
        {order.customerNote && (
          <p className="py-3 border-t border-divisor whitespace-pre-line break-words">
            <span className="block text-nota font-bold">{t('checkout.notes')}</span>
            {order.customerNote}
          </p>
        )}
        <div className="pt-3 border-t border-divisor flex justify-between text-precio font-bold">
          <span>{t('cart.total')}</span>
          <Price linterna amountMinor={order.totalMinor} className="text-acento-texto" />
        </div>
      </section>
    </div>
  );
};

/** The three notices of the "Tiempos humanos" policy, as the customer sees them. */
const DeliveryNotices: React.FC<{ order: Order }> = ({ order }) => {
  const { t } = useApp();
  const [, setTick] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setTick((x) => x + 1), 1000);
    return () => clearInterval(id);
  }, []);
  const d = order.delivery!;
  const stage = deliveryStage(order);
  const left = waitSecondsLeft(d);
  const steps = [
    { key: 'kitchen', label: t('order.dStageKitchen') },
    { key: 'left', label: t('order.dStageLeft') },
    { key: 'arrived', label: t('order.dStageArrived') },
  ];
  const reached = (k: string) => d.notices.some((n) => n.stage === k);
  const time = (k: string) => {
    const n = d.notices.find((x) => x.stage === k);
    return n ? new Date(n.at).toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit' }) : '';
  };
  return (
    <section aria-live="polite" className={`${hoja} p-5 sm:p-6 space-y-4`}>
      {d.mode === 'uber' && <p className="font-bold">{t('order.dUber')}</p>}
      <ol className="grid gap-2 sm:grid-cols-3">
        {steps.map((st) => (
          <li key={st.key} className={`rounded-hoja p-3 flex sm:flex-col sm:text-center items-center justify-between gap-2 ${reached(st.key) ? 'border-2 border-indicador bg-superficie-alta' : 'border border-divisor'}`}>
            <p className={reached(st.key) ? 'font-bold' : 'text-nota'}>{st.label}</p>
            <p className="text-nota tabular-nums">{time(st.key)}</p>
          </li>
        ))}
      </ol>
      {stage === 'arrived' && left !== null && (
        <p className="text-center font-bold">
          {left > 0 ? t('order.dWait', { time: `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}` }) : t('order.dWaitOver')}
        </p>
      )}
      {d.outcome && <p className="text-center font-bold">{d.outcome.kind === 'no_response' ? t('order.dNoResponse') : t('order.dDelivered')}</p>}
      <div className="flex flex-wrap justify-between items-center gap-3">
        <span className={chip}>{order.paymentStatus === 'paid' ? t('order.payPaid') : t('order.payPending')}</span>
        <Link href="/tiempos-humanos" className="min-h-toque inline-flex items-center font-bold underline underline-offset-4 foco-linterna">
          {t('order.policyLink')}
        </Link>
      </div>
    </section>
  );
};

/** The order waits for the gateway's confirmation. Only the server (from a verified event) moves it on. */
const OnlinePaymentNotice: React.FC<{ order: Order }> = ({ order }) => {
  const { t } = useApp();
  const token = new URLSearchParams(window.location.search).get('t') || '';
  const [intent, setIntent] = useState<{ status: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    const load = () =>
      fetch(`/api/orders/${order.id}/payment-status?t=${encodeURIComponent(token)}`)
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => alive && d && setIntent(d.intent));
    load();
    const poll = setInterval(load, 4000);
    return () => {
      alive = false;
      clearInterval(poll);
    };
  }, [order.id, token]);
  const failed = intent && ['declined', 'error', 'voided', 'expired'].includes(intent.status);
  const retry = async () => {
    setBusy(true);
    setError(null);
    const r = await fetch(`/api/orders/${order.id}/pay-online?t=${encodeURIComponent(token)}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
    const d = await r.json().catch(() => ({}));
    setBusy(false);
    if (r.ok && d.checkoutUrl) window.location.href = d.checkoutUrl;
    else setError(t('order.payRetryError'));
  };
  return (
    <section className={`${hoja} p-5 sm:p-6 space-y-3 text-center`}>
      <h2 className="font-titulo font-semibold text-plato">{failed ? t('order.payFailedTitle') : t('order.payWaitingTitle')}</h2>
      <p>{failed ? t('order.payFailed') : t('order.payWaiting')}</p>
      {(failed || !intent || intent.status === 'created') && (
        <button type="button" onClick={retry} disabled={busy} className={botonPrincipal}>
          {failed ? t('order.payRetry') : t('order.payNow')}
        </button>
      )}
      {error && <Mensaje tipo="error">{error}</Mensaje>}
    </section>
  );
};
