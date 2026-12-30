import React, { useCallback, useEffect, useState } from 'react';
import { useApp } from '../../context/AppContext';
import { NotaCliente, OpcionesPlato } from '../../components/OpcionesPlato';
import type { Order } from '../../lib/types';
import { deliveryStage, waitSecondsLeft, resolutionAmounts, whatsappLink, fillTemplate, type NoResponseResolution } from '../../lib/delivery';
import { formatCop } from '../../lib/useRestaurantStatus';
import { Truck, MessageCircle, Phone, CheckCircle2, Clock, MapPin, AlertTriangle } from 'lucide-react';

const STAGES = ['kitchen', 'left', 'arrived'] as const;
const mmss = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

/** Deliveries board: the three notices, the wait at the door, contact attempts and the close. */
export const Deliveries: React.FC = () => {
  const { t } = useApp();
  const [orders, setOrders] = useState<Order[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [, setTick] = useState(0);

  const load = useCallback(async () => {
    const r = await fetch('/api/orders?type=delivery');
    if (r.ok) setOrders(((await r.json()).orders as Order[]).filter((o) => o.type === 'delivery'));
    setLoaded(true);
  }, []);

  useEffect(() => {
    load();
    const poll = setInterval(load, 5000);
    const clock = setInterval(() => setTick((x) => x + 1), 1000);
    return () => {
      clearInterval(poll);
      clearInterval(clock);
    };
  }, [load]);

  const replace = (o: Order) => setOrders((list) => list.map((x) => (x.id === o.id ? o : x)));
  const waitMin = orders[0]?.delivery?.waitMinutes ?? 10;

  return (
    <div className="p-6 space-y-6 max-w-5xl">
      <header className="space-y-1">
        <h1 className="font-display text-2xl font-bold flex items-center gap-2">
          <Truck size={22} className="text-[rgb(var(--primary))]" /> {t('dlv.title')}
        </h1>
        <p className="text-xs text-[rgb(var(--muted))]">{t('dlv.subtitle', { min: waitMin })}</p>
      </header>
      {loaded && orders.length === 0 && <p className="text-sm text-[rgb(var(--muted))]">{t('dlv.empty')}</p>}
      <div className="grid gap-4">
        {orders.map((o) => (
          <DeliveryCard key={o.id} order={o} onChange={replace} onReload={load} />
        ))}
      </div>
    </div>
  );
};

const DeliveryCard: React.FC<{ order: Order; onChange: (o: Order) => void; onReload: () => void }> = ({ order, onChange, onReload }) => {
  const { t } = useApp();
  const d = order.delivery;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reason, setReason] = useState('');
  const [resolution, setResolution] = useState<NoResponseResolution | null>(null);
  const [uberFee, setUberFee] = useState('');
  const [reference, setReference] = useState('');

  if (!d) return null;
  const stage = deliveryStage(order);
  const left = waitSecondsLeft(d);
  const sinceArrival = d.arrivedAt ? d.contactAttempts.filter((c) => c.at >= d.arrivedAt!) : [];
  const msgs = sinceArrival.filter((c) => c.kind === 'message').length;
  const calls = sinceArrival.filter((c) => c.kind === 'call').length;
  const waitOver = left === 0;

  const post = async (url: string, body: unknown) => {
    setBusy(true);
    setError(null);
    try {
      const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const data = await r.json().catch(() => ({}));
      if (!r.ok) {
        setError(data.error === 'CONTACT_ATTEMPTS_REQUIRED' ? t('dlv.needsContact') : data.error === 'CASH_SESSION_CLOSED' ? t('pos.err_CASH_SESSION_CLOSED') : t('dlv.err'));
        onReload();
        return null;
      }
      if (data.order) onChange(data.order);
      return data.order as Order;
    } finally {
      setBusy(false);
    }
  };
  const act = (body: Record<string, unknown>) => post(`/api/orders/${order.id}/delivery`, body);
  const move = (status: string) => post(`/api/orders/${order.id}/status`, { status });

  const notify = (s: (typeof STAGES)[number]) => {
    const text = fillTemplate(t(`dlv.wa_${s}`), { name: order.guestInfo.name.split(' ')[0], number: order.orderNumber, min: d.waitMinutes });
    window.open(whatsappLink(order.guestInfo.phone, text), '_blank', 'noopener');
    act({ action: 'notice_sent', stage: s });
  };

  const amounts = resolution ? resolutionAmounts(order, resolution, Number(uberFee) || 0) : null;
  const btn = 'px-3 py-2 rounded-lg text-xs font-bold disabled:opacity-40 inline-flex items-center gap-1.5';
  const primary = `${btn} bg-[rgb(var(--primary))] text-[rgb(var(--on-primary))]`;
  const ghost = `${btn} border border-white/15 text-[rgb(var(--text))]`;

  return (
    <article className="card-lacquer rounded-2xl p-5 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="font-mono font-bold">{order.orderNumber}</span>
            <span className="text-[10px] px-2 py-0.5 rounded-full bg-white/10">{t(`dlv.channel_${order.channel || 'web'}`)}</span>
            <span className={`text-[10px] px-2 py-0.5 rounded-full ${d.mode === 'own' ? 'bg-[rgb(var(--jade))]/20 text-[rgb(var(--jade))]' : 'bg-[rgb(var(--accent))]/20 text-[rgb(var(--accent))]'}`}>
              {d.mode === 'own' ? t('dlv.own') : t('dlv.uber')} · {d.distanceM.toLocaleString('es-CO')} m{d.distanceSource === 'staff' ? ` (${t('dlv.typed')})` : ''}
            </span>
            {d.attempt > 1 && <span className="text-[10px] px-2 py-0.5 rounded-full bg-white/10">#{d.attempt}</span>}
          </div>
          <p className="text-sm font-semibold">{order.guestInfo.name}</p>
          <p className="text-xs text-[rgb(var(--muted))] flex items-center gap-1">
            <MapPin size={12} /> {order.guestInfo.address}
            {order.guestInfo.deliveryInstructions ? ` · ${order.guestInfo.deliveryInstructions}` : ''}
          </p>
          <p className="text-xs flex items-center gap-3">
            <a href={`tel:${order.guestInfo.phone}`} className="text-[rgb(var(--primary))] inline-flex items-center gap-1">
              <Phone size={12} /> {order.guestInfo.phone}
            </a>
          </p>
        </div>
        <div className="text-right space-y-1">
          <p className="font-mono font-bold">{formatCop(order.totalMinor)}</p>
          <p className="text-[11px] text-[rgb(var(--muted))]">{t(`checkout.pay_${['cash', 'card', 'qr', 'transfer', 'online'].includes(order.paymentMethod) ? order.paymentMethod : 'cash'}`)}</p>
          <p className={`text-[11px] font-semibold ${order.paymentStatus === 'paid' ? 'text-[rgb(var(--jade))]' : 'text-[rgb(var(--accent))]'}`}>
            {order.paymentStatus === 'paid' ? t('dlv.paid') : t('dlv.payPending')}
          </p>
        </div>
      </div>

      {/* What goes in the bag, to check before it leaves */}
      <ul className="text-xs space-y-1.5 border-y border-white/10 py-2">
        {order.items.map((i, idx) => (
          <li key={idx}>
            <span className="font-bold">{i.qty} × {i.name}</span>
            <OpcionesPlato mods={i.selectedModifiers} />
          </li>
        ))}
      </ul>
      <NotaCliente nota={order.customerNote} className="text-xs" />

      {/* The three notices */}
      <ol className="grid grid-cols-3 gap-2">
        {STAGES.map((s) => {
          const n = d.notices.find((x) => x.stage === s);
          const reached = !!n;
          return (
            <li key={s} className={`rounded-xl p-2.5 border text-[11px] space-y-1.5 ${reached ? 'border-[rgb(var(--primary))]/40 bg-[rgb(var(--primary))]/5' : 'border-white/5 opacity-50'}`}>
              <p className="font-semibold">{t(`dlv.stage_${s}`)}</p>
              {reached && (
                n!.whatsappAt ? (
                  <p className="text-[rgb(var(--jade))] flex items-center gap-1"><CheckCircle2 size={11} /> {t('dlv.notified')}</p>
                ) : (
                  <button disabled={busy || !order.guestInfo.phone} onClick={() => notify(s)} className="text-[rgb(var(--primary))] inline-flex items-center gap-1 font-bold disabled:opacity-40">
                    <MessageCircle size={11} /> {t('dlv.notify')}
                  </button>
                )
              )}
            </li>
          );
        })}
      </ol>

      {/* What to do now */}
      <div className="flex flex-wrap items-center gap-2">
        {stage === 'pending' && (
          <button disabled={busy} onClick={() => move('received')} className={primary}>{t('dlv.accept')}</button>
        )}
        {stage === 'kitchen' && (order.status === 'quality_check' ? (
          <button disabled={busy} onClick={() => move('out_for_delivery')} className={primary}><Truck size={13} /> {t('dlv.markLeft')}</button>
        ) : (
          <p className="text-xs text-[rgb(var(--muted))]">{t('dlv.inKitchen')}</p>
        ))}
        {stage === 'done' && d.outcome && (
          <p className="text-xs text-[rgb(var(--muted))]">
            {t(`dlv.outcome_${d.outcome.kind}`)}
            {d.outcome.resolution ? ` · ${t(`dlv.res_${d.outcome.resolution}`)}` : ''}
            {d.outcome.refundMinor ? ` · ${t('dlv.refund')} ${formatCop(d.outcome.refundMinor)}` : ''}
          </p>
        )}
        {stage === 'left' && (
          <button disabled={busy} onClick={() => act({ action: 'arrived' })} className={primary}><MapPin size={13} /> {t('dlv.markArrived')}</button>
        )}
      </div>

      {stage === 'arrived' && (
        <div className="space-y-3 border-t border-white/5 pt-3">
          <div className="flex flex-wrap items-center gap-3">
            <span className={`font-mono text-lg font-bold inline-flex items-center gap-1.5 ${waitOver ? 'text-[rgb(var(--accent))]' : 'text-[rgb(var(--primary))]'}`}>
              <Clock size={16} /> {waitOver ? t('dlv.waitOver', { min: d.waitMinutes }) : t('dlv.waitLeft', { time: mmss(left ?? 0) })}
            </span>
            <span className="text-[11px] text-[rgb(var(--muted))]">{t('dlv.attempts', { m: msgs, c: calls })}</span>
          </div>
          <div className="flex flex-wrap gap-2">
            <button disabled={busy} onClick={() => act({ action: 'contact', kind: 'message' })} className={ghost}><MessageCircle size={13} /> {t('dlv.logMessage')}</button>
            <button disabled={busy} onClick={() => act({ action: 'contact', kind: 'call' })} className={ghost}><Phone size={13} /> {t('dlv.logCall')}</button>
          </div>
          <div className="flex flex-wrap items-end gap-2">
            {waitOver && (
              <input value={reason} onChange={(e) => setReason(e.target.value)} maxLength={200} placeholder={t('dlv.lateReason')} className="flex-1 min-w-[200px] bg-[rgb(var(--background))] border border-white/10 rounded-lg px-3 py-2 text-xs" />
            )}
            <button disabled={busy || (waitOver && reason.trim().length < 5)} onClick={() => act({ action: 'delivered', reason: waitOver ? reason : undefined })} className={primary}>
              <CheckCircle2 size={13} /> {t('dlv.delivered')}
            </button>
          </div>

          {waitOver && (
            <div className="rounded-xl border border-[rgb(var(--accent))]/30 p-3 space-y-2">
              <p className="text-xs font-bold flex items-center gap-1.5 text-[rgb(var(--accent))]"><AlertTriangle size={13} /> {t('dlv.noResponse')}</p>
              {(msgs === 0 || calls === 0) && <p className="text-[11px] text-[rgb(var(--muted))]">{t('dlv.needsContact')}</p>}
              <div className="grid gap-1.5">
                {(['resend_paid', 'pickup_refund_fee', 'refund_50'] as NoResponseResolution[]).map((r) => (
                  <label key={r} className="flex items-center gap-2 text-xs cursor-pointer">
                    <input type="radio" name={`res_${order.id}`} checked={resolution === r} onChange={() => setResolution(r)} className="accent-[rgb(var(--primary))]" />
                    {t(`dlv.res_${r}`)}
                  </label>
                ))}
              </div>
              {resolution === 'pickup_refund_fee' && d.mode === 'uber' && (
                <input type="number" min={0} value={uberFee} onChange={(e) => setUberFee(e.target.value)} placeholder={t('dlv.uberFee')} className="w-full bg-[rgb(var(--background))] border border-white/10 rounded-lg px-3 py-2 text-xs" />
              )}
              {amounts && (
                <p className="text-[11px] text-[rgb(var(--muted))]">
                  {amounts.refundMinor > 0 && `${t('dlv.refund')}: ${formatCop(amounts.refundMinor)}`}
                  {amounts.extraChargeMinor > 0 && `${t('dlv.charge')}: ${formatCop(amounts.extraChargeMinor)}`}
                </p>
              )}
              <button
                disabled={busy || !resolution || msgs === 0 || calls === 0}
                onClick={() => act({ action: 'no_response', resolution, uberFeeMinor: Number(uberFee) || undefined }).then(() => setResolution(null))}
                className={primary}
              >
                {t('dlv.confirmResolution')}
              </button>
            </div>
          )}
        </div>
      )}

      {order.paymentStatus !== 'paid' && (
        <div className="flex flex-wrap items-center gap-2 border-t border-white/5 pt-3">
          <input value={reference} onChange={(e) => setReference(e.target.value)} maxLength={60} placeholder={t('dlv.payReference')} className="flex-1 min-w-[160px] bg-[rgb(var(--background))] border border-white/10 rounded-lg px-3 py-2 text-xs" />
          <button disabled={busy} onClick={() => post(`/api/orders/${order.id}/payment`, { reference: reference || undefined })} className={ghost}>
            <CheckCircle2 size={13} /> {t('dlv.payConfirm')}
          </button>
        </div>
      )}
      {error && <p className="text-[11px] text-[rgb(var(--accent))]">{error}</p>}
    </article>
  );
};
