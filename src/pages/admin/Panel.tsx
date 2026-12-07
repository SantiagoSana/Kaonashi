// KAONASHI — single panel (phase 7): sales, entregas, kitchen, costs and integrations over one date filter.
// Every figure comes from the server; this screen only lays it out. Each section downloads as CSV.
import React, { useEffect, useMemo, useState } from 'react';
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend } from 'recharts';
import { AlertTriangle, Download, Gauge, Plus, RefreshCw, Trash2 } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { formatCop } from '../../lib/useRestaurantStatus';
import { field } from './Pos';
import { sendJson } from './Staff';

type Tab = 'sales' | 'deliveries' | 'kitchen' | 'costs' | 'integrations';
const TAB_PERM: Record<Tab, string> = { sales: 'analytics:sales', deliveries: 'analytics:sales', kitchen: 'analytics:sales', costs: 'payroll:manage', integrations: 'invoices:manage' };
const CHANNELS = ['web', 'local', 'whatsapp', 'telefono'];
// Same categorical palette as the analytics screen, in fixed order.
const SERIES = ['#3987e5', '#d95926', '#199e70', '#c98500'];
const GRID = 'rgba(255,255,255,0.06)';
const AXIS = { fontSize: 11, fill: 'rgb(var(--muted))' } as const;
const primary = 'px-4 py-2 rounded-xl bg-[rgb(var(--primary))] text-[rgb(var(--on-primary))] text-xs font-bold disabled:opacity-40';
const ghost = 'px-3 py-1.5 rounded-xl border border-white/15 text-xs font-semibold disabled:opacity-40';

const todayLocal = () => new Date(Date.now() - 5 * 3600000).toISOString().slice(0, 10);
const shiftDays = (d: string, n: number) => {
  const x = new Date(`${d}T12:00:00Z`);
  x.setUTCDate(x.getUTCDate() + n);
  return x.toISOString().slice(0, 10);
};
interface DayPart { id: string; label: string; start: string; end: string }
interface Stat { n: number; avg: number | null; median: number | null; p90: number | null }

const Card: React.FC<{ title: string; children: React.ReactNode; right?: React.ReactNode }> = ({ title, children, right }) => (
  <section className="card-lacquer rounded-2xl p-4 space-y-3">
    <div className="flex items-center justify-between gap-2">
      <h3 className="text-xs font-bold uppercase tracking-widest text-[rgb(var(--muted))]">{title}</h3>
      {right}
    </div>
    {children}
  </section>
);
const Kpi: React.FC<{ label: string; value: string; hint?: string }> = ({ label, value, hint }) => (
  <div className="card-lacquer rounded-2xl p-4">
    <p className="text-[10px] uppercase tracking-widest text-[rgb(var(--muted))]">{label}</p>
    <p className="text-xl font-bold mt-1">{value}</p>
    {hint && <p className="text-[11px] text-[rgb(var(--muted))] mt-1">{hint}</p>}
  </div>
);
const Table: React.FC<{ head: string[]; rows: React.ReactNode[][]; empty: string }> = ({ head, rows, empty }) =>
  rows.length ? (
    <div className="overflow-x-auto">
      <table className="w-full text-xs">
        <thead>
          <tr className="text-left text-[rgb(var(--muted))]">{head.map((x) => <th key={x} className="p-2 font-semibold">{x}</th>)}</tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i} className="border-t border-white/5">{r.map((c, j) => <td key={j} className="p-2">{c}</td>)}</tr>
          ))}
        </tbody>
      </table>
    </div>
  ) : (
    <p className="text-xs text-[rgb(var(--muted))]">{empty}</p>
  );

export const Panel: React.FC = () => {
  const { t, can, locale } = useApp();
  const tabs = (['sales', 'deliveries', 'kitchen', 'costs', 'integrations'] as Tab[]).filter((x) => can(TAB_PERM[x]));
  const [tab, setTab] = useState<Tab>('sales');
  const active = tabs.includes(tab) ? tab : tabs[0];
  const [to, setTo] = useState(todayLocal());
  const [from, setFrom] = useState(shiftDays(todayLocal(), -29));
  const [data, setData] = useState<any>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [reload, setReload] = useState(0);
  const query = `from=${from}&to=${to}`;

  useEffect(() => {
    if (!active) return;
    let cancelled = false;
    setState('loading');
    fetch(`/api/admin/panel/${active}?${query}`)
      .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
      .then((d) => !cancelled && (setData({ ...d, _tab: active }), setState('ready')))
      .catch(() => !cancelled && setState('error'));
    return () => {
      cancelled = true;
    };
  }, [active, query, reload]);

  const num = (v: number | null | undefined, digits = 0) => (v === null || v === undefined ? '—' : new Intl.NumberFormat(locale, { maximumFractionDigits: digits }).format(v));
  const pct = (v: number | null | undefined) => (v === null || v === undefined ? '—' : `${num(v, 1)} %`);
  const mins = (v: number | null | undefined) => (v === null || v === undefined ? '—' : t('panel.minutes', { n: num(v, 1) }));
  const partLabel = (id: string, parts: DayPart[] = data?.dayparts || []) => parts.find((p) => p.id === id)?.label || t('panel.offPart');
  const d = data && data._tab === active ? data : null;

  const presets: [string, () => void][] = [
    [t('panel.last7'), () => (setFrom(shiftDays(todayLocal(), -6)), setTo(todayLocal()))],
    [t('panel.last30'), () => (setFrom(shiftDays(todayLocal(), -29)), setTo(todayLocal()))],
    [t('panel.thisMonth'), () => (setFrom(`${todayLocal().slice(0, 7)}-01`), setTo(todayLocal()))],
  ];

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-serif flex items-center gap-2"><Gauge size={20} /> {t('panel.title')}</h1>
          <p className="text-xs text-[rgb(var(--muted))] mt-1">{t('panel.subtitle')}</p>
        </div>
        <div className="flex flex-wrap items-end gap-2">
          {presets.map(([label, fn]) => <button key={label} onClick={fn} className={ghost}>{label}</button>)}
          <label className="text-[10px] text-[rgb(var(--muted))]">{t('panel.from')}<input type="date" className={field} value={from} max={to} onChange={(e) => e.target.value && setFrom(e.target.value)} /></label>
          <label className="text-[10px] text-[rgb(var(--muted))]">{t('panel.to')}<input type="date" className={field} value={to} min={from} onChange={(e) => e.target.value && setTo(e.target.value)} /></label>
          <button onClick={() => setReload((x) => x + 1)} className={ghost} aria-label={t('panel.refresh')}><RefreshCw size={12} /></button>
          {active && <a href={`/api/admin/panel/${active}?${query}&format=csv`} className={ghost}><Download size={12} className="inline mr-1" />CSV</a>}
        </div>
      </header>

      <nav className="flex flex-wrap gap-2" role="tablist">
        {tabs.map((x) => (
          <button key={x} role="tab" aria-selected={x === active} onClick={() => setTab(x)}
            className={`px-4 py-2 rounded-xl text-xs font-bold ${x === active ? 'bg-[rgb(var(--primary))] text-[rgb(var(--on-primary))]' : 'border border-white/15'}`}>
            {t(`panel.tab_${x}`)}
          </button>
        ))}
      </nav>

      {state === 'error' && <p className="text-sm text-red-400">{t('panel.error')}</p>}
      {state === 'loading' && !d && <p className="text-sm text-[rgb(var(--muted))]">{t('panel.loading')}</p>}
      {d && active === 'sales' && <Sales d={d} />}
      {d && active === 'deliveries' && <Deliveries d={d} />}
      {d && active === 'kitchen' && <Kitchen d={d} />}
      {d && active === 'costs' && <Costs d={d} />}
      {d && active === 'integrations' && <Integrations d={d} />}
      {active && active !== 'integrations' && can('settings:manage') && <DayParts onSaved={() => setReload((x) => x + 1)} />}
    </div>
  );

  function Sales({ d }: { d: any }) {
    const daily = useMemo(() => {
      const m = new Map<string, any>();
      for (const r of d.rows) {
        const x = m.get(r.day) || { day: r.day };
        x[r.channel] = (x[r.channel] || 0) + r.revenueMinor;
        m.set(r.day, x);
      }
      return [...m.values()];
    }, [d]);
    return (
      <div className="space-y-4">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <Kpi label={t('panel.revenue')} value={formatCop(d.totals.revenueMinor)} />
          <Kpi label={t('panel.orders')} value={num(d.totals.orders)} />
          <Kpi label={t('panel.avgTicket')} value={formatCop(d.totals.avgTicketMinor)} />
          <Kpi label={t('panel.unpaid')} value={num(d.totals.unpaid)} hint={t('panel.unpaidHint')} />
        </div>
        <Card title={t('panel.byDayChannel')}>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={daily} margin={{ top: 8, right: 8, left: 0, bottom: 0 }} barCategoryGap={2}>
                <CartesianGrid vertical={false} stroke={GRID} />
                <XAxis dataKey="day" tick={AXIS} tickFormatter={(v) => v.slice(5)} minTickGap={20} axisLine={false} tickLine={false} />
                <YAxis tick={AXIS} tickFormatter={(v) => formatCop(v)} width={84} axisLine={false} tickLine={false} />
                <Tooltip cursor={{ fill: 'rgba(255,255,255,0.04)' }} formatter={(v: any) => formatCop(Number(v))} contentStyle={{ background: '#14171D', border: '1px solid rgba(255,255,255,0.1)', borderRadius: 12, fontSize: 11 }} />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                {CHANNELS.map((c, i) => <Bar key={c} dataKey={c} name={t(`panel.ch_${c}`)} stackId="s" fill={SERIES[i]} />)}
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>
        <div className="grid lg:grid-cols-2 gap-4">
          <Card title={t('panel.byChannel')}>
            <Table head={[t('panel.channel'), t('panel.orders'), t('panel.revenue'), t('panel.avgTicket')]} empty={t('panel.empty')}
              rows={d.byChannel.map((x: any) => [t(`panel.ch_${x.key}`), num(x.orders), formatCop(x.revenueMinor), formatCop(x.avgTicketMinor)])} />
          </Card>
          <Card title={t('panel.byPart')}>
            <Table head={[t('panel.part'), t('panel.orders'), t('panel.revenue'), t('panel.avgTicket')]} empty={t('panel.empty')}
              rows={d.byPart.map((x: any) => [partLabel(x.key), num(x.orders), formatCop(x.revenueMinor), formatCop(x.avgTicketMinor)])} />
          </Card>
        </div>
        <Card title={t('panel.payMethods')}>
          <Table head={[t('panel.method'), t('panel.charges'), t('panel.base'), t('panel.surcharge'), t('panel.tips'), t('panel.total')]} empty={t('panel.empty')}
            rows={d.paymentMethods.map((x: any) => [t(`panel.pm_${x.key}`), num(x.count), formatCop(x.amountMinor), formatCop(x.surchargeMinor), formatCop(x.tipMinor), formatCop(x.totalMinor)])} />
          <p className="text-[11px] text-[rgb(var(--muted))]">{t('panel.payMethodsHint')}</p>
        </Card>
        <Card title={t('panel.byDay')}>
          <Table head={[t('panel.day'), t('panel.orders'), t('panel.revenue'), t('panel.avgTicket')]} empty={t('panel.empty')}
            rows={d.byDay.map((x: any) => [x.key, num(x.orders), formatCop(x.revenueMinor), formatCop(x.avgTicketMinor)])} />
        </Card>
      </div>
    );
  }

  function Deliveries({ d }: { d: any }) {
    const stage = (s: Stat) => [num(s.n), mins(s.avg), mins(s.median), mins(s.p90)];
    return (
      <div className="space-y-4">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <Kpi label={t('panel.deliveries')} value={num(d.total)} />
          <Kpi label={t('panel.own')} value={num(d.own.orders)} hint={t('panel.feesLine', { v: formatCop(d.own.feeMinor) })} />
          <Kpi label={t('panel.uber')} value={num(d.uber.orders)} hint={t('panel.distanceLine', { v: num(d.uber.distance.median) })} />
          <Kpi label={t('panel.failed')} value={num(d.outcomes.no_response)} hint={t('panel.failedHint', { n: num(d.outcomes.delivered_late) })} />
        </div>
        <Card title={t('panel.stages')}>
          <Table head={[t('panel.stage'), t('panel.measured'), t('panel.avg'), t('panel.median'), t('panel.p90')]} empty={t('panel.empty')}
            rows={['toKitchen', 'kitchenToLeft', 'leftToArrived', 'arrivedToDone'].map((s) => [t(`panel.st_${s}`), ...stage(d.stages[s])])} />
        </Card>
        <Card title={t('panel.resolutions')}>
          <Table head={[t('panel.resolution'), t('panel.count'), t('panel.refunded')]} empty={t('panel.empty')}
            rows={Object.entries(d.resolutions).map(([k, v]: any) => [t(`panel.res_${k}`), num(v.count), formatCop(v.refundMinor)])} />
        </Card>
        <Card title={t('panel.failedList')}>
          <Table head={[t('panel.order'), t('panel.date'), t('panel.type'), t('panel.contacts'), t('panel.resolution'), t('panel.refunded')]} empty={t('panel.noFailed')}
            rows={d.failed.map((x: any) => [x.orderNumber, x.date.slice(0, 10), t(x.mode === 'own' ? 'panel.own' : 'panel.uber'), num(x.contactAttempts), t(`panel.res_${x.resolution}`), formatCop(x.refundMinor)])} />
        </Card>
      </div>
    );
  }

  function Kitchen({ d }: { d: any }) {
    const row = (label: string, s: Stat) => [label, num(s.n), mins(s.avg), mins(s.median), mins(s.p90)];
    const head = [t('panel.group'), t('panel.measured'), t('panel.avg'), t('panel.median'), t('panel.p90')];
    return (
      <div className="space-y-4">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <Kpi label={t('panel.kitchenAvg')} value={mins(d.overall.avg)} />
          <Kpi label={t('panel.median')} value={mins(d.overall.median)} />
          <Kpi label={t('panel.p90')} value={mins(d.overall.p90)} hint={t('panel.p90Hint')} />
          <Kpi label={t('panel.untimed')} value={num(d.untimed)} hint={t('panel.untimedHint')} />
        </div>
        <p className="text-[11px] text-[rgb(var(--muted))]">{t('panel.kitchenHint')}</p>
        <div className="grid lg:grid-cols-2 gap-4">
          <Card title={t('panel.byChannel')}><Table head={head} empty={t('panel.empty')} rows={d.byChannel.map((x: any) => row(t(`panel.ch_${x.key}`), x))} /></Card>
          <Card title={t('panel.byPart')}><Table head={head} empty={t('panel.empty')} rows={d.byPart.map((x: any) => row(partLabel(x.key), x))} /></Card>
        </div>
        <Card title={t('panel.slowest')}>
          <Table head={[t('panel.order'), t('panel.date'), t('panel.channel'), t('panel.items'), t('panel.time')]} empty={t('panel.empty')}
            rows={d.slowest.map((x: any) => [x.orderNumber, x.date.slice(0, 16).replace('T', ' '), t(`panel.ch_${x.channel}`), num(x.items), mins(x.minutes)])} />
        </Card>
        <Card title={t('panel.byDay')}><Table head={head} empty={t('panel.empty')} rows={d.byDay.map((x: any) => row(x.key, x))} /></Card>
      </div>
    );
  }

  function Costs({ d }: { d: any }) {
    const f = d.food;
    const kind = (real: boolean | null) => (real === null ? '—' : real ? t('panel.real') : t('panel.estimated'));
    return (
      <div className="space-y-4">
        {d.labor.missing.length > 0 && (
          <p className="text-xs text-amber-300 flex gap-2"><AlertTriangle size={14} className="shrink-0" />{t('panel.laborMissing', { n: d.labor.missing.length })}</p>
        )}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <Kpi label={t('panel.foodReal')} value={pct(f.realPct)} hint={formatCop(f.realMinor)} />
          <Kpi label={t('panel.foodTheo')} value={pct(f.theoreticalPct)} hint={formatCop(f.theoreticalMinor)} />
          <Kpi label={t('panel.waste')} value={formatCop(f.wasteMinor)} hint={t('panel.countDiff', { v: formatCop(f.countDifferenceMinor) })} />
          <Kpi label={t('panel.foodSales')} value={formatCop(f.foodSalesMinor)} hint={t('panel.purchases', { v: formatCop(f.purchasesMinor) })} />
        </div>
        <p className="text-[11px] text-[rgb(var(--muted))]">{f.counts ? t('panel.foodHint') : t('panel.foodNoCount')}</p>
        <Card title={t('panel.laborByPart')}>
          <Table head={[t('panel.part'), t('panel.revenue'), t('panel.laborCost'), t('panel.laborPct'), t('panel.kind')]} empty={t('panel.empty')}
            rows={d.labor.byPart.map((x: any) => [partLabel(x.key), formatCop(x.salesMinor), formatCop(x.laborMinor), pct(x.laborPct), kind(x.real)])} />
          {d.labor.unassignedMinor > 0 && <p className="text-[11px] text-[rgb(var(--muted))]">{t('panel.unassigned', { v: formatCop(d.labor.unassignedMinor) })}</p>}
          <p className="text-[11px] text-[rgb(var(--muted))]">{t('panel.laborHint')}</p>
        </Card>
        <Card title={t('panel.months')}>
          <Table head={[t('panel.month'), t('panel.payroll'), t('panel.revenue'), t('panel.weight'), t('panel.kind')]} empty={t('panel.empty')}
            rows={d.months.map((x: any) => [x.month, formatCop(x.payrollMinor), formatCop(x.salesMinor), pct(x.pct), kind(x.real)])} />
        </Card>
        <Card title={t('panel.periods')}>
          <Table head={[t('panel.period'), t('panel.people'), t('panel.laborCost'), t('panel.kind')]} empty={t('panel.empty')}
            rows={d.labor.periods.map((p: any) => [`${p.start} → ${p.end}`, p.unpriced ? `${num(p.people)} (+${num(p.unpriced)} ${t('panel.unpriced')})` : num(p.people), formatCop(p.costMinor), kind(p.real)])} />
        </Card>
        <Card title={t('panel.blocks')}>
          <Table head={[t('panel.day'), t('panel.part'), t('panel.revenue'), t('panel.laborCost'), t('panel.laborPct'), t('panel.kind')]} empty={t('panel.empty')}
            rows={d.labor.blocks.map((b: any) => [b.day, partLabel(b.part), formatCop(b.salesMinor), formatCop(b.laborMinor), pct(b.laborPct), kind(b.real)])} />
        </Card>
      </div>
    );
  }

  function Integrations({ d }: { d: any }) {
    return (
      <div className="space-y-4">
        <div className="grid grid-cols-2 lg:grid-cols-3 gap-3">
          <Kpi label={t('panel.invoicesOpen')} value={num(d.invoices.length)} hint={t('panel.rejectedN', { n: num(d.invoices.filter((i: any) => i.status === 'rejected').length) })} />
          {d.payroll && <Kpi label={t('panel.payrollOpen')} value={num(d.payroll.length)} />}
          <Kpi label={t('panel.unreconciled')} value={num(d.unreconciled.length)} />
        </div>
        <p className="text-[11px] text-[rgb(var(--muted))]">{t('panel.integrationsHint')}</p>
        <Card title={t('panel.invoices')}>
          <Table head={[t('panel.order'), t('panel.docKind'), t('panel.status'), t('panel.total'), t('panel.detail'), t('panel.date')]} empty={t('panel.allClear')}
            rows={d.invoices.map((i: any) => [i.orderNumber, t(`panel.doc_${i.kind}`), t(`panel.inv_${i.status}`), formatCop(i.totalMinor), i.rejectReason || t('panel.attempts', { n: i.attempts }), (i.at || '').slice(0, 10)])} />
        </Card>
        {d.payroll && (
          <Card title={t('panel.payrollDocs')}>
            <Table head={[t('panel.period'), t('panel.status'), t('panel.detail')]} empty={t('panel.allClear')}
              rows={d.payroll.map((p: any) => [`${p.start} → ${p.end}`, t(`panel.ne_${p.providerStatus}`, { s: p.providerStatus }), p.rejectReason || (p.adjusting ? t('panel.adjusting') : '')])} />
          </Card>
        )}
        <Card title={t('panel.payments')}>
          <Table head={[t('panel.problem'), t('panel.reference'), t('panel.amount'), t('panel.date')]} empty={t('panel.allClear')}
            rows={d.unreconciled.map((u: any) => [t(`panel.un_${u.kind}`), u.ref, formatCop(u.amountMinor), (u.at || '').slice(0, 10)])} />
        </Card>
      </div>
    );
  }
};

/** The blocks of the day ("turnos") the panel groups by. Admin only; the server checks they don't overlap. */
const DayParts: React.FC<{ onSaved: () => void }> = ({ onSaved }) => {
  const { t } = useApp();
  const [parts, setParts] = useState<DayPart[] | null>(null);
  const [open, setOpen] = useState(false);
  const [msg, setMsg] = useState('');
  useEffect(() => {
    if (open) fetch('/api/admin/panel/dayparts').then((r) => r.json()).then((d) => setParts(d.dayparts)).catch(() => {});
  }, [open]);
  const set = (i: number, k: keyof DayPart, v: string) => setParts((p) => p!.map((x, j) => (j === i ? { ...x, [k]: v } : x)));
  const save = async () => {
    const body = { dayparts: parts!.map((p, i) => ({ ...p, id: p.id || `t${i + 1}` })) };
    const r = await sendJson('/api/admin/panel/dayparts', body);
    setMsg(r.ok ? t('panel.partsSaved') : t(r.error === 'DAYPARTS_OVERLAP' ? 'panel.partsOverlap' : 'panel.partsInvalid'));
    if (r.ok) onSaved();
  };
  return (
    <section className="card-lacquer rounded-2xl p-4 space-y-3">
      <button onClick={() => setOpen(!open)} className="text-xs font-bold uppercase tracking-widest text-[rgb(var(--muted))]">{t('panel.partsTitle')} {open ? '−' : '+'}</button>
      {open && parts && (
        <div className="space-y-2">
          <p className="text-[11px] text-[rgb(var(--muted))]">{t('panel.partsHint')}</p>
          {parts.map((p, i) => (
            <div key={i} className="flex flex-wrap gap-2 items-center">
              <input className={field} value={p.label} maxLength={30} onChange={(e) => set(i, 'label', e.target.value)} aria-label={t('panel.part')} />
              <input type="time" className={field} value={p.start} onChange={(e) => set(i, 'start', e.target.value)} aria-label={t('panel.from')} />
              <input type="time" className={field} value={p.end} onChange={(e) => set(i, 'end', e.target.value)} aria-label={t('panel.to')} />
              <button onClick={() => setParts(parts.filter((_, j) => j !== i))} className={ghost} disabled={parts.length < 2} aria-label={t('panel.remove')}><Trash2 size={12} /></button>
            </div>
          ))}
          <div className="flex gap-2 items-center">
            <button onClick={() => setParts([...parts, { id: `t${Date.now() % 100000}`, label: '', start: '12:00', end: '15:00' }])} className={ghost} disabled={parts.length >= 6}><Plus size={12} className="inline" /> {t('panel.addPart')}</button>
            <button onClick={save} className={primary}>{t('panel.save')}</button>
            {msg && <span className="text-xs text-[rgb(var(--muted))]">{msg}</span>}
          </div>
        </div>
      )}
    </section>
  );
};
