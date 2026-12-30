import React, { useState, useEffect } from 'react';
import { useRoute, Link } from 'wouter';
import { useApp } from '../context/AppContext';
import { optionsText } from '../lib/modifiers';
import { Price } from '../components/Price';
import { Order } from '../lib/types';
import { deliveryStage, waitSecondsLeft } from '../lib/delivery';
import { Check, CircleAlert } from 'lucide-react';
import { CabeceraEnso } from '../components/enso/CabeceraEnso';
import { ENSO } from '../lib/imagenesCarta';
import { avanceDe, etapasDe } from '../lib/seguimiento';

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
      <div className="enso en-washi en-ped en-pago en-seg">
        <CabeceraEnso />
        <p role="status" aria-busy="true" className="en-p-vacio min-h-[60vh]">
          {t('order.loading')}
        </p>
      </div>
    );
  }

  if (!order) {
    return (
      <div className="enso en-washi en-ped en-pago en-seg">
        <CabeceraEnso />
        <div className="en-p-vacio px-6!">
          <img src={ENSO.tinta.srcPeq} width={ENSO.tinta.w} height={ENSO.tinta.h} alt="" />
          <h1 className="en-disp">{t('order.notFound')}</h1>
          <p>{t('order.notFoundBody')}</p>
          <Link href="/menu" className="en-btn en-btn-tinta">
            {t('order.backToMenu')}
          </Link>
        </div>
      </div>
    );
  }

  const etapas = etapasDe(order);

  return (
    <div className="enso en-washi en-ped en-pago en-seg">
      <CabeceraEnso />
      <div className="en-m-cont en-s-hoja">
        <div className="grid gap-10">
          <div className="en-s-estado">
            <div className="grid gap-2">
              <h1 className="en-disp en-minus en-s-h1">{t('order.title')}</h1>
              <p className="en-s-num" translate="no">
                {order.orderNumber}
              </p>
            </div>
            {/* The ensō closes as the order advances; the words inside say the same. */}
            <div className="en-s-aro" style={{ '--avance': avanceDe(order) } as React.CSSProperties}>
              <img src={ENSO.tinta.srcPeq} width={ENSO.tinta.w} height={ENSO.tinta.h} alt="" className="en-s-fondo" />
              {avanceDe(order) > 0 && <img src={ENSO.tinta.srcPeq} width={ENSO.tinta.w} height={ENSO.tinta.h} alt="" className="en-s-tinta" />}
              <p aria-live="polite" className="en-disp">
                {t(`order.st_${order.status}`)}
              </p>
            </div>
          </div>

          {order.status === 'awaiting_payment' && <OnlinePaymentNotice order={order} />}
          {order.type === 'delivery' && order.delivery && <DeliveryNotices order={order} />}
          {order.type === 'delivery' && order.deliveryPin && <p className="en-s-pin">{t('order.courierPin', { pin: order.deliveryPin })}</p>}

          {etapas.length > 0 && (
            <ol aria-label={t('order.stepsLabel')} className="en-s-etapas">
              {etapas.map((e) => (
                <li key={e.clave} aria-current={e.estado === 'actual' ? 'step' : undefined}>
                  <span>{t(`order.${e.texto}`)}</span>
                  {e.estado === 'actual' && <span>{t('order.now')}</span>}
                  {e.estado === 'hecha' && (
                    <span>
                      <Check size={18} strokeWidth={1.5} aria-hidden="true" />
                      <span className="sr-only">{t('order.done')}</span>
                    </span>
                  )}
                </li>
              ))}
            </ol>
          )}
        </div>

        <section aria-labelledby="detalle-titulo" className="en-p-resumen">
          <h2 id="detalle-titulo" className="en-disp en-minus">
            {t('order.detail')}
          </h2>
          <ul>
            {order.items.map((item, idx) => (
              <li key={idx} className="en-p-linea">
                <div className="en-p-linea-cab">
                  <span className="en-disp en-minus en-p-nombre">
                    {item.qty} × {item.name}
                  </span>
                  <Price linterna amountMinor={item.priceMinor * item.qty - item.discountMinor} className="en-m-precio" />
                </div>
                {!!item.selectedModifiers?.length && <p className="en-p-nota">{optionsText(item.selectedModifiers, locale)}</p>}
                {item.discountMinor > 0 && <p className="en-p-nota">{t('order.discountApplied')}</p>}
              </li>
            ))}
          </ul>
          {order.customerNote && (
            <p className="en-s-nota">
              <strong>{t('checkout.notes')}</strong>
              {order.customerNote}
            </p>
          )}
          <dl className="en-p-cuenta">
            <div className="en-p-total">
              <dt>{t('cart.total')}</dt>
              <dd>
                <Price linterna amountMinor={order.totalMinor} className="en-m-precio" />
              </dd>
            </div>
          </dl>
        </section>
      </div>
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
    <section aria-label={t('order.dNotices')} className="en-s-aviso">
      {d.mode === 'uber' && <p>{t('order.dUber')}</p>}
      <ol className="en-s-avisos">
        {steps.map((st) => (
          <li key={st.key} className={reached(st.key) ? 'en-s-dado' : ''}>
            <span>{st.label}</span>
            <span className="en-num-t">{time(st.key)}</span>
          </li>
        ))}
      </ol>
      {/* Not a live region: the clock changes every second and would never stop talking. */}
      {stage === 'arrived' && left !== null && (
        <p role="timer" className="en-disp en-num-t">
          {left > 0 ? t('order.dWait', { time: `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}` }) : t('order.dWaitOver')}
        </p>
      )}
      <div role="status">{d.outcome && <p>{d.outcome.kind === 'no_response' ? t('order.dNoResponse') : t('order.dDelivered')}</p>}</div>
      <div className="en-s-fila">
        <span className="en-p-nota">{order.paymentStatus === 'paid' ? t('order.payPaid') : t('order.payPending')}</span>
        <Link href="/tiempos-humanos" className="en-p-enlace">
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
    <section className="en-s-aviso">
      <h2 className="en-disp">{failed ? t('order.payFailedTitle') : t('order.payWaitingTitle')}</h2>
      <p>{failed ? t('order.payFailed') : t('order.payWaiting')}</p>
      {(failed || !intent || intent.status === 'created') && (
        <button type="button" onClick={retry} disabled={busy} className="en-btn en-btn-tinta">
          {failed ? t('order.payRetry') : t('order.payNow')}
        </button>
      )}
      {error && (
        <p role="alert" className="en-p-error">
          <CircleAlert size={16} aria-hidden="true" />
          {error}
        </p>
      )}
    </section>
  );
};
