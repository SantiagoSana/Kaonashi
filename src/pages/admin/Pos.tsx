import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useApp } from '../../context/AppContext';
import { NotaCliente, OpcionesPlato } from '../../components/OpcionesPlato';
import type { CashSession, InvoiceDocument, Order, Payment, TenderMethod } from '../../lib/types';
import { TENDER_METHODS, TILL_METHODS } from '../../lib/types';
import QRCode from 'qrcode';
import { planCharge, splitEvenly, type TenderInput } from '../../lib/pos';
import { formatCop } from '../../lib/useRestaurantStatus';
import { Wallet, Plus, Trash2, CheckCircle2, Receipt, Undo2, Lock, Unlock, ArrowDownUp, Globe, X } from 'lucide-react';

type PosOrder = Order & { baseDueMinor: number };
interface Detail {
  order: Order;
  payments: Payment[];
  invoices: InvoiceDocument[];
  baseDueMinor: number;
  refundedMinor: number;
  suggestedRefundMinor: number;
  intents: Intent[];
  onlinePayments: boolean;
}
interface Intent { id: string; reference: string; label?: string; amountMinor: number; status: string; methodType?: string; checkoutUrl?: string; unapplied?: boolean }
interface Row {
  key: number;
  method: TenderMethod;
  amount: string;
  tip: string;
  received: string;
  reference: string;
  label: string;
}

/** Counting at closing includes online (from the gateway's dashboard); a cashier records only the till methods. */
const METHODS: TenderMethod[] = TENDER_METHODS;
const newKey = () => `pos-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
/** Translated error, or the generic one when the code has no text. */
const errText = (t: (k: string) => string, code?: string) => {
  const s = t(`pos.err_${code}`);
  return !code || s.includes('pos.err_') ? t('dlv.err') : s;
};
const num = (s: string) => (s.trim() === '' ? 0 : Math.round(Number(s)));
export const field = 'w-full bg-[rgb(var(--background))] border border-white/10 rounded-lg px-3 py-2 text-xs';
export const chip = (on: boolean) => `px-3 py-1.5 rounded-full text-xs border ${on ? 'border-[rgb(var(--primary))] bg-[rgb(var(--primary))]/15 text-[rgb(var(--primary))] font-bold' : 'border-white/10 text-[rgb(var(--muted))]'}`;
const primary = 'px-4 py-2.5 rounded-xl bg-[rgb(var(--primary))] text-[rgb(var(--on-primary))] text-xs font-bold disabled:opacity-40';
const ghost = 'px-3 py-2 rounded-xl border border-white/15 text-xs font-semibold disabled:opacity-40';

/** The till: cash shift, orders to charge, split and mixed payments, invoices and refunds. */
export const Pos: React.FC = () => {
  const { t, can } = useApp();
  const [session, setSession] = useState<CashSession | null | undefined>(undefined);
  const [charges, setCharges] = useState(0);
  const [orders, setOrders] = useState<PosOrder[]>([]);
  const [selected, setSelected] = useState<string | null>(null);

  const loadSession = useCallback(async () => {
    const r = await fetch('/api/pos/session');
    if (!r.ok) return setSession(null);
    const d = await r.json();
    setSession(d.session);
    setCharges(d.charges || 0);
  }, []);
  const loadOrders = useCallback(async () => {
    const r = await fetch('/api/pos/orders');
    if (r.ok) setOrders((await r.json()).orders);
  }, []);

  useEffect(() => {
    loadSession();
    loadOrders();
    const poll = setInterval(loadOrders, 5000);
    return () => clearInterval(poll);
  }, [loadSession, loadOrders]);

  const refresh = () => {
    loadSession();
    loadOrders();
  };

  return (
    <div className="p-6 space-y-6 max-w-6xl">
      <header className="space-y-1">
        <h1 className="font-display text-2xl font-bold flex items-center gap-2">
          <Wallet size={22} className="text-[rgb(var(--primary))]" /> {t('pos.title')}
        </h1>
        <p className="text-xs text-[rgb(var(--muted))]">{t('pos.subtitle')}</p>
      </header>

      {session !== undefined && <ShiftCard session={session} charges={charges} canManage={can('cash:manage')} onChange={refresh} />}

      <div className="grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)] gap-6 items-start">
        <section className="card-lacquer rounded-2xl p-4 space-y-2">
          <p className="text-xs font-bold uppercase tracking-wider">{t('pos.toCharge')}</p>
          {orders.length === 0 && <p className="text-xs text-[rgb(var(--muted))]">{t('pos.nothingToCharge')}</p>}
          {orders.map((o) => (
            <button key={o.id} onClick={() => setSelected(o.id)} className={`w-full text-left rounded-xl px-3 py-2.5 border transition ${selected === o.id ? 'border-[rgb(var(--primary))] bg-[rgb(var(--primary))]/10' : 'border-white/10 hover:border-white/25'}`}>
              <div className="flex justify-between gap-2 text-xs">
                <span className="font-mono font-bold">{o.orderNumber}</span>
                <span className="font-bold">{formatCop(o.baseDueMinor)}</span>
              </div>
              <div className="flex justify-between gap-2 text-[11px] text-[rgb(var(--muted))]">
                <span>
                  {t(`dlv.channel_${o.channel || 'web'}`)} · {o.type === 'dine_in' ? t('pos.table', { n: o.tableNumber || '—' }) : t(`pos.type_${o.type}`)}
                </span>
                <span className="truncate max-w-[45%]">{o.guestInfo.name}</span>
              </div>
            </button>
          ))}
        </section>

        {selected ? <ChargePanel key={selected} orderId={selected} sessionOpen={!!session} onDone={refresh} /> : <p className="text-sm text-[rgb(var(--muted))] p-4">{t('pos.pickOrder')}</p>}
      </div>

      {can('cash:manage') && <ShiftHistory refreshKey={session?.id || 'none'} />}
    </div>
  );
};

const ShiftCard: React.FC<{ session: CashSession | null; charges: number; canManage: boolean; onChange: () => void }> = ({ session, charges, canManage, onChange }) => {
  const { t } = useApp();
  const [float, setFloat] = useState('');
  const [mode, setMode] = useState<'none' | 'move' | 'close'>('none');
  const [move, setMove] = useState({ kind: 'out' as 'in' | 'out', amount: '', reason: '' });
  const [count, setCount] = useState<Record<TenderMethod, string>>({ cash: '', card: '', qr: '', transfer: '', online: '' });
  const [note, setNote] = useState('');
  const [check, setCheck] = useState<{ expected: Record<TenderMethod, number>; diff: Record<TenderMethod, number> } | null>(null);
  const [closed, setClosed] = useState<CashSession | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const post = async (url: string, body: unknown) => {
    setBusy(true);
    setError(null);
    try {
      const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const d = await r.json().catch(() => ({}));
      return { ok: r.ok, d };
    } finally {
      setBusy(false);
    }
  };

  if (!session) {
    return (
      <section className="card-lacquer rounded-2xl p-5 space-y-3">
        <p className="text-sm font-semibold flex items-center gap-2"><Lock size={15} className="text-[rgb(var(--accent))]" /> {t('pos.shiftClosed')}</p>
        {closed && <ClosedSummary s={closed} />}
        {canManage ? (
          <form
            className="flex flex-wrap items-end gap-3"
            onSubmit={async (e) => {
              e.preventDefault();
              const { ok, d } = await post('/api/pos/session/open', { openingFloatMinor: num(float) });
              if (!ok) return setError(errText(t, d.error));
              setClosed(null);
              setFloat('');
              onChange();
            }}
          >
            <label className="space-y-1">
              <span className="text-xs text-[rgb(var(--muted))]">{t('pos.openingFloat')}</span>
              <input value={float} onChange={(e) => setFloat(e.target.value)} type="number" min={0} required className={field} />
            </label>
            <button disabled={busy} className={primary}><Unlock size={13} className="inline mr-1" />{t('pos.openShift')}</button>
          </form>
        ) : (
          <p className="text-xs text-[rgb(var(--muted))]">{t('pos.askManager')}</p>
        )}
        {error && <p className="text-xs text-[rgb(var(--accent))]">{error}</p>}
      </section>
    );
  }

  return (
    <section className="card-lacquer rounded-2xl p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-sm font-semibold flex items-center gap-2 text-[rgb(var(--jade))]"><Unlock size={15} /> {t('pos.shiftOpen')}</p>
          <p className="text-[11px] text-[rgb(var(--muted))]">
            {t('pos.shiftInfo', { at: new Date(session.openedAt).toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit' }), float: formatCop(session.openingFloatMinor), n: charges })}
          </p>
        </div>
        {canManage && (
          <div className="flex gap-2">
            <button onClick={() => setMode(mode === 'move' ? 'none' : 'move')} className={ghost}><ArrowDownUp size={13} className="inline mr-1" />{t('pos.movement')}</button>
            <button onClick={() => { setMode(mode === 'close' ? 'none' : 'close'); setCheck(null); }} className={ghost}><Lock size={13} className="inline mr-1" />{t('pos.closeShift')}</button>
          </div>
        )}
      </div>

      {mode === 'move' && (
        <form
          className="grid sm:grid-cols-4 gap-3 items-end"
          onSubmit={async (e) => {
            e.preventDefault();
            const { ok } = await post('/api/pos/session/movement', { kind: move.kind, amountMinor: num(move.amount), reason: move.reason });
            if (!ok) return setError(t('dlv.err'));
            setMove({ kind: 'out', amount: '', reason: '' });
            setMode('none');
          }}
        >
          <div className="flex gap-2">
            {(['out', 'in'] as const).map((k) => (
              <button type="button" key={k} onClick={() => setMove({ ...move, kind: k })} className={chip(move.kind === k)}>{t(`pos.move_${k}`)}</button>
            ))}
          </div>
          <input value={move.amount} onChange={(e) => setMove({ ...move, amount: e.target.value })} type="number" min={1} required placeholder={t('pos.amount')} className={field} />
          <input value={move.reason} onChange={(e) => setMove({ ...move, reason: e.target.value })} minLength={3} maxLength={140} required placeholder={t('pos.moveReason')} className={field} />
          <button disabled={busy} className={primary}>{t('pos.save')}</button>
        </form>
      )}

      {mode === 'close' && (
        <form
          className="space-y-3"
          onSubmit={async (e) => {
            e.preventDefault();
            const counted = Object.fromEntries(METHODS.map((m) => [m, num(count[m])]));
            const { ok, d } = await post('/api/pos/session/close', { counted, note: note || undefined });
            if (!ok) {
              if (d.error === 'NOTE_REQUIRED') {
                setCheck({ expected: d.expectedMinor, diff: d.differenceMinor });
                return setError(t('pos.err_NOTE_REQUIRED'));
              }
              return setError(t('dlv.err'));
            }
            setClosed(d.session);
            setMode('none');
            setCount({ cash: '', card: '', qr: '', transfer: '', online: '' });
            setNote('');
            setCheck(null);
            onChange();
          }}
        >
          <p className="text-[11px] text-[rgb(var(--muted))]">{t('pos.blindCount')}</p>
          <div className="grid sm:grid-cols-4 gap-3">
            {METHODS.map((m) => (
              <label key={m} className="space-y-1">
                <span className="text-xs text-[rgb(var(--muted))]">{t(`checkout.pay_${m}`)}</span>
                <input value={count[m]} onChange={(e) => setCount({ ...count, [m]: e.target.value })} type="number" min={0} required className={field} />
                {check && (
                  <span className={`block text-[10px] ${check.diff[m] === 0 ? 'text-[rgb(var(--jade))]' : 'text-[rgb(var(--accent))]'}`}>
                    {t('pos.expected', { v: formatCop(check.expected[m]) })} · {check.diff[m] > 0 ? '+' : ''}{formatCop(check.diff[m])}
                  </span>
                )}
              </label>
            ))}
          </div>
          {check && <input value={note} onChange={(e) => setNote(e.target.value)} minLength={5} maxLength={300} required placeholder={t('pos.diffNote')} className={field} />}
          <button disabled={busy} className={primary}>{t('pos.closeShift')}</button>
        </form>
      )}
      {error && <p className="text-xs text-[rgb(var(--accent))]">{error}</p>}
    </section>
  );
};

const ClosedSummary: React.FC<{ s: CashSession }> = ({ s }) => {
  const { t } = useApp();
  if (!s.expectedMinor || !s.differenceMinor) return null;
  return (
    <div className="grid sm:grid-cols-4 gap-2 text-[11px]">
      {METHODS.map((m) => (
        <div key={m} className="rounded-lg border border-white/10 p-2">
          <p className="font-semibold">{t(`checkout.pay_${m}`)}</p>
          <p className="text-[rgb(var(--muted))]">{t('pos.expected', { v: formatCop(s.expectedMinor![m]) })}</p>
          <p className={s.differenceMinor![m] === 0 ? 'text-[rgb(var(--jade))]' : 'text-[rgb(var(--accent))]'}>{t('pos.difference', { v: formatCop(s.differenceMinor![m]) })}</p>
        </div>
      ))}
    </div>
  );
};

const ChargePanel: React.FC<{ orderId: string; sessionOpen: boolean; onDone: () => void }> = ({ orderId, sessionOpen, onDone }) => {
  const { t, can } = useApp();
  const [detail, setDetail] = useState<Detail | null>(null);
  const [rows, setRows] = useState<Row[]>([]);
  const [queue, setQueue] = useState<number[]>([]);
  const [wantsInvoice, setWantsInvoice] = useState(false);
  const [buyer, setBuyer] = useState({ docType: 'CC', docNumber: '', name: '', email: '' });
  const [idemKey, setIdemKey] = useState(newKey());
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const r = await fetch(`/api/pos/orders/${orderId}`);
    if (!r.ok) return;
    const d: Detail = await r.json();
    setDetail(d);
    return d;
  }, [orderId]);

  const row = (amount: number, label = ''): Row => ({ key: Math.random(), method: 'cash', amount: String(amount), tip: '', received: '', reference: '', label });
  useEffect(() => {
    load().then((d) => d && setRows(d.baseDueMinor > 0 ? [row(d.baseDueMinor)] : []));
  }, [load]);

  const due = detail?.baseDueMinor ?? 0;
  const tenders: TenderInput[] = rows.map((r) => ({
    method: r.method, amountMinor: num(r.amount), tipMinor: num(r.tip) || undefined,
    receivedMinor: r.method === 'cash' && r.received ? num(r.received) : undefined, reference: r.reference || undefined, label: r.label || undefined,
  }));
  const plan = useMemo(() => (due > 0 && tenders.length ? planCharge(due, tenders) : null), [due, JSON.stringify(tenders)]);
  const update = (key: number, patch: Partial<Row>) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)));

  const split = (n: number) => {
    const parts = splitEvenly(due, n);
    setQueue(parts.slice(1));
    setRows([row(parts[0], t('pos.person', { n: 1 }))]);
  };

  // While a Wompi QR is on screen, refresh until the gateway's event arrives (the server applies it, not this page).
  const waiting = !!detail?.intents.some((i) => i.status === 'created' || i.status === 'pending');
  useEffect(() => {
    if (!waiting) return;
    const poll = setInterval(async () => {
      const next = await load();
      if (next && !next.intents.some((i) => i.status === 'created' || i.status === 'pending')) {
        onDone();
        if (next.baseDueMinor > 0) setRows([row(next.baseDueMinor)]);
        else setRows([]);
      }
    }, 4000);
    return () => clearInterval(poll);
  }, [waiting, load]);

  const onlineLink = async (amountMinor: number, label: string) => {
    setBusy(true);
    setError(null);
    try {
      const r = await fetch(`/api/pos/orders/${orderId}/online`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ amountMinor, label: label || undefined }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) return setError(errText(t, d.error));
      await load();
    } finally {
      setBusy(false);
    }
  };

  const charge = async () => {
    if (!plan || !plan.ok) return;
    setBusy(true);
    setError(null);
    setDone(null);
    try {
      const body: any = { idempotencyKey: idemKey, tenders };
      if (wantsInvoice) body.buyer = { docType: buyer.docType, docNumber: buyer.docNumber, name: buyer.name, email: buyer.email || undefined };
      const r = await fetch(`/api/pos/orders/${orderId}/charge`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) return setError(errText(t, d.error));
      // Only after success: the next charge gets a new key. A network retry of this one reuses it and charges nothing.
      setIdemKey(newKey());
      const change = (d.payments as Payment[]).reduce((s, p) => s + (p.changeMinor || 0), 0);
      setDone([t('pos.charged'), change ? t('pos.change', { v: formatCop(change) }) : '', d.invoice ? t(`pos.inv_${d.invoice.status}`) + (d.invoice.number ? ` ${d.invoice.number}` : '') : ''].filter(Boolean).join(' · '));
      setWantsInvoice(false);
      setBuyer({ docType: 'CC', docNumber: '', name: '', email: '' });
      const next = await load();
      if (next && next.baseDueMinor > 0) {
        const n = queue.length ? queue[0] : next.baseDueMinor;
        const personNo = rows[0]?.label ? Number((rows[0].label.match(/\d+/) || ['0'])[0]) + 1 : 0;
        setRows([row(Math.min(n, next.baseDueMinor), personNo ? t('pos.person', { n: personNo }) : '')]);
        setQueue(queue.slice(1));
      } else setRows([]);
      onDone();
    } finally {
      setBusy(false);
    }
  };

  if (!detail) return <div className="p-4 text-xs text-[rgb(var(--muted))]">…</div>;
  const o = detail.order;
  const total = plan && plan.ok ? plan.tenders.reduce((s, x) => s + x.chargedMinor, 0) : 0;

  return (
    <section className="card-lacquer rounded-2xl p-5 space-y-4">
      <div className="flex justify-between gap-3">
        <div>
          <p className="font-mono font-bold">{o.orderNumber}</p>
          <p className="text-[11px] text-[rgb(var(--muted))]">{o.guestInfo.name} · {o.type === 'dine_in' ? t('pos.table', { n: o.tableNumber || '—' }) : t(`pos.type_${o.type}`)}</p>
        </div>
        <div className="text-right">
          <p className="text-[11px] text-[rgb(var(--muted))]">{t('pos.due')}</p>
          <p className="text-xl font-bold">{formatCop(due)}</p>
        </div>
      </div>

      <ul className="text-xs space-y-1 border-y border-white/10 py-2">
        {o.items.map((i, idx) => (
          <li key={idx} className="flex justify-between gap-2"><div className="min-w-0">{i.qty} × {i.name}<OpcionesPlato mods={i.selectedModifiers} className="text-[11px]" /></div><span>{formatCop(i.priceMinor * i.qty - (i.discountMinor || 0))}</span></li>
        ))}
        {o.deliveryFeeMinor > 0 && <li className="flex justify-between"><span>{t('pos.deliveryFee')}</span><span>{formatCop(o.deliveryFeeMinor)}</span></li>}
      </ul>
      <NotaCliente nota={o.customerNote} className="text-xs" />

      {detail.payments.length > 0 && (
        <div className="space-y-1">
          <p className="text-[11px] font-bold uppercase tracking-wider">{t('pos.paymentsSoFar')}</p>
          {detail.payments.map((p) => (
            <p key={p.id} className={`text-[11px] flex justify-between ${p.kind === 'refund' ? 'text-[rgb(var(--accent))]' : ''}`}>
              <span>{p.label ? `${p.label} · ` : ''}{t(`checkout.pay_${p.method}`)}{p.surchargeMinor ? ` (+${formatCop(p.surchargeMinor)})` : ''}{p.tipMinor ? ` · ${t('pos.tip')} ${formatCop(p.tipMinor)}` : ''}</span>
              <span>{formatCop(p.amountMinor + p.surchargeMinor + p.tipMinor)}</span>
            </p>
          ))}
          {detail.invoices.map((d) => <InvoiceLine key={d.id} d={d} onChange={load} />)}
        </div>
      )}

      {due > 0 && (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] text-[rgb(var(--muted))]">{t('pos.splitIn')}</span>
            {[2, 3, 4, 5, 6].map((n) => (
              <button key={n} type="button" onClick={() => split(n)} className={chip(false)}>{n}</button>
            ))}
            <button type="button" onClick={() => { setQueue([]); setRows([row(due)]); }} className={chip(false)}>{t('pos.whole')}</button>
            {queue.length > 0 && <span className="text-[11px] text-[rgb(var(--muted))]">{t('pos.partsLeft', { n: queue.length })}</span>}
          </div>

          {rows.map((r, idx) => {
            const p = plan && plan.ok ? plan.tenders[idx] : null;
            return (
              <div key={r.key} className="rounded-xl border border-white/10 p-3 space-y-2">
                <div className="flex flex-wrap gap-2 items-center">
                  {TILL_METHODS.map((m) => (
                    <button key={m} type="button" onClick={() => update(r.key, { method: m })} className={chip(r.method === m)}>{t(`checkout.pay_${m}`)}</button>
                  ))}
                  {rows.length > 1 && (
                    <button type="button" onClick={() => setRows(rows.filter((x) => x.key !== r.key))} className="ml-auto text-[rgb(var(--muted))]" aria-label={t('pos.remove')}><Trash2 size={14} /></button>
                  )}
                </div>
                <div className="grid sm:grid-cols-4 gap-2">
                  <input value={r.amount} onChange={(e) => update(r.key, { amount: e.target.value })} type="number" min={1} placeholder={t('pos.amount')} className={field} />
                  <input value={r.tip} onChange={(e) => update(r.key, { tip: e.target.value })} type="number" min={0} placeholder={t('pos.tipOptional')} className={field} />
                  {r.method === 'cash' ? (
                    <input value={r.received} onChange={(e) => update(r.key, { received: e.target.value })} type="number" min={0} placeholder={t('pos.received')} className={field} />
                  ) : (
                    <input value={r.reference} onChange={(e) => update(r.key, { reference: e.target.value })} maxLength={60} placeholder={t('pos.reference')} className={field} />
                  )}
                  <input value={r.label} onChange={(e) => update(r.key, { label: e.target.value })} maxLength={40} placeholder={t('pos.whoPays')} className={field} />
                </div>
                {p && (
                  <p className="text-[11px] text-[rgb(var(--muted))]">
                    {p.surchargeMinor ? `${t('pos.cardAdj', { v: formatCop(p.surchargeMinor) })} · ` : ''}{t('pos.toCollect', { v: formatCop(p.chargedMinor) })}{p.changeMinor ? ` · ${t('pos.change', { v: formatCop(p.changeMinor) })}` : ''}
                  </p>
                )}
              </div>
            );
          })}
          <button type="button" onClick={() => setRows([...rows, row(Math.max(0, due - tenders.reduce((s, x) => s + x.amountMinor, 0)))])} className={ghost}>
            <Plus size={13} className="inline mr-1" />{t('pos.addMethod')}
          </button>

          <label className="flex items-center gap-2 text-xs cursor-pointer">
            <input type="checkbox" checked={wantsInvoice} onChange={(e) => setWantsInvoice(e.target.checked)} className="accent-[rgb(var(--primary))]" />
            {t('pos.wantsInvoice')}
          </label>
          {wantsInvoice && (
            <div className="grid sm:grid-cols-4 gap-2">
              <select value={buyer.docType} onChange={(e) => setBuyer({ ...buyer, docType: e.target.value })} className={field}>
                {['CC', 'CE', 'NIT', 'PP'].map((d) => <option key={d} value={d}>{d}</option>)}
              </select>
              <input value={buyer.docNumber} onChange={(e) => setBuyer({ ...buyer, docNumber: e.target.value })} placeholder={t('pos.docNumber')} autoComplete="off" className={field} />
              <input value={buyer.name} onChange={(e) => setBuyer({ ...buyer, name: e.target.value })} placeholder={t('pos.buyerName')} className={field} />
              <input value={buyer.email} onChange={(e) => setBuyer({ ...buyer, email: e.target.value })} type="email" placeholder={t('pos.buyerEmail')} className={field} />
              <p className="sm:col-span-4 text-[10px] text-[rgb(var(--muted))]">{t('pos.buyerPrivacy')}</p>
            </div>
          )}

          {plan && !plan.ok && <p className="text-xs text-[rgb(var(--accent))]">{errText(t, plan.error)}</p>}
          {plan && plan.ok && plan.remainingMinor > 0 && <p className="text-[11px] text-[rgb(var(--muted))]">{t('pos.remaining', { v: formatCop(plan.remainingMinor) })}</p>}
          {!sessionOpen && <p className="text-xs text-[rgb(var(--accent))]">{t('pos.err_CASH_SESSION_CLOSED')}</p>}
          <div className="flex flex-wrap gap-2">
            <button onClick={charge} disabled={busy || !sessionOpen || !plan || !plan.ok} className={primary}>
              <Receipt size={13} className="inline mr-1" />{t('pos.chargeBtn', { v: formatCop(total) })}
            </button>
            {detail.onlinePayments && rows.length === 1 && (
              <button onClick={() => onlineLink(num(rows[0].amount), rows[0].label)} disabled={busy || !sessionOpen || num(rows[0].amount) <= 0} className={ghost}>
                <Globe size={13} className="inline mr-1" />{t('pos.onlineQr', { v: formatCop(num(rows[0].amount)) })}
              </button>
            )}
          </div>
        </>
      )}

      {detail.intents.filter((i) => i.status === 'created' || i.status === 'pending').map((i) => (
        <OnlineQr key={i.id} intent={i} onCancel={async () => { await fetch(`/api/pos/intents/${i.id}/cancel`, { method: 'POST' }); load(); }} />
      ))}
      {detail.intents.filter((i) => i.status === 'declined' || i.status === 'error').slice(0, 1).map((i) => (
        <p key={i.id} className="text-[11px] text-[rgb(var(--accent))]">{t('pos.onlineDeclined', { ref: i.reference })}</p>
      ))}
      {error && <p className="text-xs text-[rgb(var(--accent))]">{error}</p>}
      {done && <p className="text-xs text-[rgb(var(--jade))] flex items-center gap-1.5"><CheckCircle2 size={14} /> {done}</p>}
      {due === 0 && !done && <p className="text-xs text-[rgb(var(--jade))]">{t('pos.fullyPaid')}</p>}

      {can('orders:cancel_refund') && detail.payments.some((p) => p.kind === 'charge') && <RefundForm detail={detail} onDone={() => { load(); onDone(); }} />}
    </section>
  );
};

/** Status of an electronic document, with the manual number field when it is issued in Vector POS. */
export const InvoiceLine: React.FC<{ d: InvoiceDocument; onChange: () => void }> = ({ d, onChange }) => {
  const { t } = useApp();
  const [number, setNumber] = useState('');
  const [busy, setBusy] = useState(false);
  const color = d.status === 'accepted' ? 'text-[rgb(var(--jade))]' : d.status === 'rejected' ? 'text-[rgb(var(--accent))]' : 'text-[rgb(var(--primary))]';
  const save = async () => {
    setBusy(true);
    await fetch(`/api/admin/invoices/${d.id}/manual`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ number }) });
    setBusy(false);
    onChange();
  };
  return (
    <div className="text-[11px] flex flex-wrap items-center gap-2">
      <Receipt size={12} className={color} />
      <span>{t(`pos.kind_${d.kind}`)} · {formatCop(d.totalMinor)}</span>
      <span className={`font-semibold ${color}`}>{t(`pos.inv_${d.status}`)}{d.number ? ` ${d.number}` : ''}</span>
      {d.rejectReason && <span className="text-[rgb(var(--muted))]">({d.rejectReason === 'PROVIDER_UNAVAILABLE' ? t('pos.providerDown') : d.rejectReason})</span>}
      {d.receiptUrl && <a href={d.receiptUrl} target="_blank" rel="noopener noreferrer" className="underline">{t('pos.receipt')}</a>}
      {d.provider === 'manual' && d.status === 'pending' && (
        <span className="flex gap-1 items-center">
          <input value={number} onChange={(e) => setNumber(e.target.value)} placeholder={t('pos.vectorNumber')} className={`${field} !w-40 !py-1`} />
          <button disabled={busy || number.trim().length < 2} onClick={save} className={ghost}>{t('pos.save')}</button>
        </span>
      )}
    </div>
  );
};

const RefundForm: React.FC<{ detail: Detail; onDone: () => void }> = ({ detail, onDone }) => {
  const { t } = useApp();
  const [open, setOpen] = useState(detail.suggestedRefundMinor > 0);
  const [amount, setAmount] = useState(detail.suggestedRefundMinor ? String(detail.suggestedRefundMinor) : '');
  const [method, setMethod] = useState<TenderMethod>(detail.payments.find((p) => p.kind === 'charge')?.method || 'cash');
  const [reason, setReason] = useState(detail.order.delivery?.outcome?.resolution ? t(`pos.refundReason_${detail.order.delivery.outcome.resolution}`) : '');
  const [key, setKey] = useState(newKey());
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <div className="border-t border-white/10 pt-3 space-y-2">
      {detail.suggestedRefundMinor > 0 && <p className="text-[11px] text-[rgb(var(--accent))]">{t('pos.refundOwed', { v: formatCop(detail.suggestedRefundMinor) })}</p>}
      <button type="button" onClick={() => setOpen(!open)} className={ghost}><Undo2 size={13} className="inline mr-1" />{t('pos.refund')}</button>
      {open && (
        <form
          className="grid sm:grid-cols-4 gap-2 items-end"
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            setMsg(null);
            const r = await fetch(`/api/pos/orders/${detail.order.id}/refund`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ idempotencyKey: key, amountMinor: num(amount), method, reason }) });
            const d = await r.json().catch(() => ({}));
            setBusy(false);
            if (!r.ok) return setMsg(errText(t, d.error));
            setKey(newKey());
            setMsg(`${t('pos.refunded')} · ${t(`pos.inv_${d.creditNote?.status || 'pending'}`)}`);
            onDone();
          }}
        >
          <input value={amount} onChange={(e) => setAmount(e.target.value)} type="number" min={1} required placeholder={t('pos.amount')} className={field} />
          <select value={method} onChange={(e) => setMethod(e.target.value as TenderMethod)} className={field}>
            {[...TILL_METHODS, ...(detail.payments.some((p) => p.gatewayTransactionId) ? (['online'] as const) : [])].map((m) => <option key={m} value={m}>{t(`checkout.pay_${m}`)}</option>)}
          </select>
          <input value={reason} onChange={(e) => setReason(e.target.value)} minLength={5} maxLength={200} required placeholder={t('pos.refundWhy')} className={field} />
          <button disabled={busy} className={primary}>{t('pos.refundBtn')}</button>
          <p className="sm:col-span-4 text-[10px] text-[rgb(var(--muted))]">{t('pos.refundHint')}</p>
        </form>
      )}
      {msg && <p className="text-xs">{msg}</p>}
    </div>
  );
};

const ShiftHistory: React.FC<{ refreshKey: string }> = ({ refreshKey }) => {
  const { t } = useApp();
  const [sessions, setSessions] = useState<CashSession[]>([]);
  useEffect(() => {
    fetch('/api/pos/sessions').then((r) => (r.ok ? r.json() : { sessions: [] })).then((d) => setSessions((d.sessions || []).filter((s: CashSession) => s.status === 'closed')));
  }, [refreshKey]);
  if (!sessions.length) return null;
  return (
    <section className="card-lacquer rounded-2xl p-5 space-y-2 overflow-x-auto">
      <p className="text-xs font-bold uppercase tracking-wider">{t('pos.history')}</p>
      <table className="w-full text-[11px]">
        <thead className="text-[rgb(var(--muted))] text-left">
          <tr>
            <th className="py-1 pr-2">{t('pos.closedAt')}</th>
            {METHODS.map((m) => <th key={m} className="py-1 pr-2">{t(`checkout.pay_${m}`)}</th>)}
            <th className="py-1">{t('pos.note')}</th>
          </tr>
        </thead>
        <tbody>
          {sessions.map((s) => (
            <tr key={s.id} className="border-t border-white/5">
              <td className="py-1 pr-2 whitespace-nowrap">{s.closedAt ? new Date(s.closedAt).toLocaleString('es-CO', { dateStyle: 'short', timeStyle: 'short' }) : '—'}</td>
              {METHODS.map((m) => {
                const diff = s.differenceMinor?.[m] ?? 0;
                return (
                  <td key={m} className="py-1 pr-2 whitespace-nowrap">
                    {formatCop(s.countedMinor?.[m] ?? 0)} <span className={diff === 0 ? 'text-[rgb(var(--muted))]' : 'text-[rgb(var(--accent))]'}>({diff > 0 ? '+' : ''}{formatCop(diff)})</span>
                  </td>
                );
              })}
              <td className="py-1 text-[rgb(var(--muted))]">{s.closingNote || ''}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
};

/** QR of the gateway's checkout for the customer's phone. The bill is charged when the gateway confirms. */
const OnlineQr: React.FC<{ intent: Intent; onCancel: () => void }> = ({ intent, onCancel }) => {
  const { t } = useApp();
  const [img, setImg] = useState<string | null>(null);
  const url = intent.checkoutUrl ? new URL(intent.checkoutUrl, window.location.origin).toString() : '';
  useEffect(() => {
    if (url) QRCode.toDataURL(url, { margin: 1, width: 220 }).then(setImg).catch(() => setImg(null));
  }, [url]);
  return (
    <div className="rounded-xl border border-[rgb(var(--primary))]/40 p-3 flex flex-wrap items-center gap-4">
      {img && <img src={img} alt={t('pos.onlineQrAlt')} className="w-36 h-36 rounded-lg bg-white p-1" />}
      <div className="space-y-1 text-xs">
        <p className="font-semibold">{intent.label ? `${intent.label} · ` : ''}{formatCop(intent.amountMinor)}</p>
        <p className="text-[11px] text-[rgb(var(--muted))]">{t('pos.onlineWaiting')}</p>
        <p className="text-[10px] font-mono text-[rgb(var(--muted))]">{intent.reference}</p>
        <div className="flex gap-2 pt-1">
          <a href={url} target="_blank" rel="noopener noreferrer" className="underline text-[11px]">{t('pos.onlineOpen')}</a>
          {intent.status === 'created' && <button onClick={onCancel} className="text-[11px] text-[rgb(var(--muted))] inline-flex items-center gap-1"><X size={11} />{t('pos.onlineCancel')}</button>}
        </div>
      </div>
    </div>
  );
};
