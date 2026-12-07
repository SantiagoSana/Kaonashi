import React, { useCallback, useEffect, useState } from 'react';
import { useApp } from '../../context/AppContext';
import { formatCop } from '../../lib/useRestaurantStatus';
import { field, chip } from './Pos';
import { sendJson, type EmployeeRow } from './Staff';
import { AlertTriangle, ChevronDown, ChevronRight, Download, Landmark } from 'lucide-react';

interface Line { code: string; group: 'earning' | 'deduction' | 'employer' | 'provision'; label: string; amountMinor: number; formula: string }
interface Result {
  employeeId: string; name: string; activeDays: number; lines: Line[]; ibcMinor: number; notes: string[]; missing: string[]; excluded?: string;
  totals: { earningsMinor: number; deductionsMinor: number; netMinor: number; employerMinor: number; provisionsMinor: number; employerCostMinor: number };
}
interface Period {
  id: string; kind: string; start: string; end: string; status: string; dirty: boolean; adjusting: boolean; results: Result[];
  payment: { date: string; method: string; reference: string } | null; provider: { name: string; externalId: string | null; status: string; rejectReason?: string; adjustments: unknown[] } | null;
  history: { at: string; from: string; to: string; reason?: string }[]; paramsUsed: { payroll: { validFrom: string } | null } | null;
}
interface Novelty { id: string; employeeId: string; kind: string; days?: number; amountMinor?: number; salary?: boolean; support: string; description?: string }
interface CompareRow { employeeId: string; name: string; code: string; label: string; oursMinor: number; theirsMinor: number | null; diffMinor: number | null; note: string }
interface Detail { period: Period; novelties: Novelty[]; employees: EmployeeRow[]; absences: { shiftId: string; employeeId: string; date: string; minutes: number }[]; excused: { shiftId: string; employeeId: string; date: string; minutes: number }[]; settings: { mode: string }; provider: string | null; compare: { rows: CompareRow[]; compared: boolean; allClear: boolean } }

type Tab = 'periods' | 'params' | 'termination';
const primary = 'px-4 py-2 rounded-xl bg-[rgb(var(--primary))] text-[rgb(var(--on-primary))] text-xs font-bold disabled:opacity-40';
const ghost = 'px-3 py-1.5 rounded-xl border border-white/15 text-xs font-semibold disabled:opacity-40';
const todayLocal = () => new Date(Date.now() - 5 * 3600_000).toISOString().slice(0, 10);
const STATUSES = ['open', 'prenomina', 'approved', 'paid', 'transmitted'];
const PAY_ERRORS = ['MISSING_VALUES', 'RECALCULATE', 'NOT_CALCULATED', 'PERIOD_LOCKED', 'PERIOD_OVERLAP', 'REASON_REQUIRED', 'NOT_APPROVED', 'NOT_PAID', 'NO_PROVIDER', 'PROVIDER_UNAVAILABLE', 'PII_KEY_MISSING', 'INVALID_NOVELTY', 'OUTSIDE_PERIOD', 'PARAMS_DATE_TAKEN', 'INVALID_PARAMS', 'PARALLEL_NOT_CLEAR', 'INVALID_TERMINATION', 'INVALID_PAYMENT'];
const errKey = (e?: string) => `pay.err_${e && PAY_ERRORS.includes(e) ? e : 'generic'}`;
/** Readable names for the values a calculation still needs. */
const missText = (t: (k: string, v?: any) => string, list: string[]) =>
  [...new Set(list.map((k) => (k.startsWith('arlPctByLevel') ? 'arlPctByLevel' : k)))].map((k) => (['payKind', 'salaryMinor', 'hourlyMinor'].includes(k) ? t(`pay.miss_${k}`) : t(`pay.p_${k}`))).join(', ');
/** COP minor units are whole pesos. Accepts "1.750.905" or "1750905". */
const pesosToMinor = (s: string) => Math.round(Number(s.replace(/\./g, '').replace(',', '.')));

/** Payroll: periods, novelties, the pre-payroll with each line's formula, approval, payment and the parallel trial. */
export const Payroll: React.FC = () => {
  const { t } = useApp();
  const [tab, setTab] = useState<Tab>('periods');
  const [settings, setSettings] = useState<{ mode: string } | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const load = useCallback(async () => {
    const r = await fetch('/api/admin/payroll/settings');
    if (r.ok) setSettings((await r.json()).settings);
  }, []);
  useEffect(() => {
    load();
  }, [load]);
  const switchMode = async (mode: string) => {
    const r = await sendJson('/api/admin/payroll/settings', { mode });
    setMsg(r.ok ? null : r.error === 'PARALLEL_NOT_CLEAR' ? t('pay.notClear', { n: r.data.clearPeriods }) : t(errKey(r.error)));
    load();
  };
  return (
    <div className="p-6 space-y-5 max-w-7xl">
      <header className="space-y-1">
        <h1 className="font-display text-2xl font-bold flex items-center gap-2"><Landmark size={20} className="text-[rgb(var(--primary))]" /> {t('pay.title')}</h1>
        <p className="text-xs text-[rgb(var(--muted))]">{t('pay.subtitle')}</p>
      </header>
      {settings && (
        <div className={`rounded-2xl border p-3 text-xs flex flex-wrap items-center justify-between gap-2 ${settings.mode === 'parallel' ? 'border-amber-500/30 bg-amber-950/20' : 'border-[rgb(var(--jade))]/30'}`}>
          <span>{settings.mode === 'parallel' ? t('pay.modeParallel') : t('pay.modeOfficial')}</span>
          <button onClick={() => switchMode(settings.mode === 'parallel' ? 'official' : 'parallel')} className={ghost}>{settings.mode === 'parallel' ? t('pay.makeOfficial') : t('pay.backToParallel')}</button>
        </div>
      )}
      {msg && <p className="text-xs text-[rgb(var(--accent))]">{msg}</p>}
      <div className="flex flex-wrap gap-2">
        {(['periods', 'params', 'termination'] as Tab[]).map((x) => <button key={x} onClick={() => setTab(x)} className={chip(tab === x)}>{t(`pay.tab_${x}`)}</button>)}
      </div>
      {tab === 'periods' && <Periods />}
      {tab === 'params' && <Params />}
      {tab === 'termination' && <Termination />}
    </div>
  );
};

const Periods: React.FC = () => {
  const { t } = useApp();
  const [list, setList] = useState<(Period & { people: number; netMinor: number; costMinor: number })[]>([]);
  const [open, setOpen] = useState<string | null>(null);
  const [kind, setKind] = useState('biweekly');
  const [date, setDate] = useState(todayLocal());
  const [err, setErr] = useState<string | null>(null);
  const load = useCallback(async () => {
    const r = await fetch('/api/admin/payroll/periods');
    if (r.ok) setList((await r.json()).periods);
  }, []);
  useEffect(() => {
    load();
  }, [load]);
  if (open) return <PeriodDetail id={open} onBack={() => { setOpen(null); load(); }} />;
  return (
    <div className="space-y-3">
      <div className="card-lacquer rounded-2xl p-3 flex flex-wrap items-end gap-2">
        <select className={`${field} max-w-[160px]`} value={kind} onChange={(x) => setKind(x.target.value)}>
          <option value="biweekly">{t('pay.biweekly')}</option>
          <option value="monthly">{t('pay.monthly')}</option>
        </select>
        <label className="text-[10px] text-[rgb(var(--muted))]">{t('pay.dateInPeriod')}<input type="date" className={field} value={date} onChange={(x) => setDate(x.target.value)} /></label>
        <button
          onClick={async () => {
            const r = await sendJson('/api/admin/payroll/periods', { kind, date });
            setErr(r.ok ? null : t(errKey(r.error)));
            if (r.ok) setOpen(r.data.period.id);
          }}
          className={primary}
        >
          {t('pay.newPeriod')}
        </button>
      </div>
      {err && <p className="text-xs text-[rgb(var(--accent))]">{err}</p>}
      {list.length === 0 && <p className="text-sm text-[rgb(var(--muted))]">{t('pay.noPeriods')}</p>}
      {list.map((p) => (
        <button key={p.id} onClick={() => setOpen(p.id)} className="w-full card-lacquer rounded-xl p-3 text-left text-xs flex flex-wrap justify-between gap-2">
          <span><b>{p.start} → {p.end}</b> · {t(`pay.st_${p.status}`)}{p.adjusting && ` · ${t('pay.adjusting')}`}</span>
          <span className="text-[rgb(var(--muted))]">{t('pay.summary', { n: p.people, net: formatCop(p.netMinor), cost: formatCop(p.costMinor) })}</span>
        </button>
      ))}
    </div>
  );
};

const PeriodDetail: React.FC<{ id: string; onBack: () => void }> = ({ id, onBack }) => {
  const { t, can } = useApp();
  const [d, setD] = useState<Detail | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [openRow, setOpenRow] = useState<string | null>(null);
  const [reason, setReason] = useState('');
  const [payment, setPayment] = useState({ date: todayLocal(), method: 'mixed', reference: '' });
  const canApprove = can('payroll:approve');
  const load = useCallback(async () => {
    const r = await fetch(`/api/admin/payroll/periods/${id}`);
    if (r.ok) setD(await r.json());
  }, [id]);
  useEffect(() => {
    load();
  }, [load]);
  if (!d) return null;
  const p = d.period;
  const act = async (path: string, body: unknown = {}, done?: string) => {
    setBusy(true);
    const r = await sendJson(`/api/admin/payroll/periods/${id}/${path}`, body);
    setBusy(false);
    setMsg(r.ok ? done || null : r.error === 'MISSING_VALUES' ? t('pay.err_MISSING_VALUES', { list: missText(t, r.data.missing || []) }) : t(errKey(r.error)));
    load();
    return r.ok;
  };
  const editable = p.status === 'open' || p.status === 'prenomina';
  const name = (eid: string) => d.employees.find((e) => e.id === eid)?.name || p.results.find((r) => r.employeeId === eid)?.name || '—';
  const missing = [...new Set(p.results.flatMap((r) => r.missing))];
  const sum = (k: keyof Result['totals']) => p.results.reduce((a, r) => a + r.totals[k], 0);

  return (
    <div className="space-y-4">
      <button onClick={onBack} className="text-xs underline text-[rgb(var(--muted))]">← {t('pay.allPeriods')}</button>
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="font-display text-lg font-bold">{p.start} → {p.end}</h2>
        {STATUSES.map((s) => <span key={s} className={chip(p.status === s)}>{t(`pay.st_${s}`)}</span>)}
      </div>
      {p.paramsUsed?.payroll && <p className="text-[11px] text-[rgb(var(--muted))]">{t('pay.paramsUsed', { d: p.paramsUsed.payroll.validFrom })}</p>}
      {msg && <p className="text-xs">{msg}</p>}
      {missing.length > 0 && (
        <p className="rounded-xl border border-amber-500/30 bg-amber-950/20 p-3 text-xs text-amber-300 flex gap-2"><AlertTriangle size={14} /> {t('pay.missing', { list: missText(t, missing) })}</p>
      )}
      {p.dirty && p.status === 'prenomina' && <p className="text-xs text-amber-400">{t('pay.dirty')}</p>}

      <div className="flex flex-wrap gap-2">
        {editable && <button disabled={busy} onClick={() => act('calculate', {}, t('pay.calculated'))} className={primary}>{p.results.length ? t('pay.recalculate') : t('pay.calculate')}</button>}
        {p.status === 'prenomina' && canApprove && <button disabled={busy || p.dirty || missing.length > 0} onClick={() => act('approve', {}, t('pay.approved'))} className={primary}>{t('pay.approve')}</button>}
        {(p.status === 'paid' || (p.adjusting && p.status === 'approved')) && d.provider && canApprove && (
          <button disabled={busy} onClick={() => act('transmit', {}, t('pay.transmitted'))} className={ghost}>{p.adjusting ? t('pay.sendAdjustment') : t('pay.transmit', { p: d.provider })}</button>
        )}
        {['approved', 'paid', 'transmitted'].includes(p.status) && canApprove && (
          <>
            <a href={`/api/admin/payroll/periods/${id}/bank.csv`} className={ghost}><Download size={12} className="inline mr-1" />{t('pay.bankList')}</a>
            <a href={`/api/admin/payroll/periods/${id}/pila.csv`} className={ghost}><Download size={12} className="inline mr-1" />{t('pay.pila')}</a>
          </>
        )}
      </div>
      {['approved', 'paid', 'transmitted'].includes(p.status) && <p className="text-[11px] text-[rgb(var(--muted))]">{t('pay.exportsHint')}</p>}
      {p.status === 'approved' && !p.adjusting && canApprove && (
        <div className="card-lacquer rounded-xl p-3 grid sm:grid-cols-4 gap-2 items-end">
          <label className="text-[10px] text-[rgb(var(--muted))]">{t('pay.paidOn')}<input type="date" className={field} value={payment.date} onChange={(x) => setPayment({ ...payment, date: x.target.value })} /></label>
          <select className={field} value={payment.method} onChange={(x) => setPayment({ ...payment, method: x.target.value })}>
            {['mixed', 'nequi', 'cash', 'transfer', 'other'].map((m) => <option key={m} value={m}>{t(`pay.m_${m}`)}</option>)}
          </select>
          <input className={field} placeholder={t('pay.reference')} value={payment.reference} onChange={(x) => setPayment({ ...payment, reference: x.target.value })} />
          <button disabled={busy || payment.reference.trim().length < 2} onClick={() => act('pay', payment, t('pay.paidOk'))} className={primary}>{t('pay.registerPayment')}</button>
        </div>
      )}
      {p.payment && <p className="text-xs text-[rgb(var(--muted))]">{t('pay.paidLine', { d: p.payment.date, m: t(`pay.m_${p.payment.method}`), r: p.payment.reference })}</p>}
      {p.provider && <p className="text-xs text-[rgb(var(--muted))]">{t('pay.providerLine', { p: p.provider.name, s: p.provider.status, id: p.provider.externalId || '—', n: p.provider.adjustments.length })}</p>}
      {['approved', 'paid', 'transmitted'].includes(p.status) && canApprove && (
        <div className="flex flex-wrap gap-2 items-center">
          <input className={`${field} max-w-sm`} placeholder={t('pay.reopenReason')} value={reason} onChange={(x) => setReason(x.target.value)} />
          <button disabled={busy || reason.trim().length < 5} onClick={async () => (await act('reopen', { reason }, t('pay.reopened'))) && setReason('')} className={ghost}>{p.status === 'transmitted' ? t('pay.reopenAdjust') : t('pay.reopen')}</button>
        </div>
      )}

      {p.results.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="text-left text-[rgb(var(--muted))]">
                <th className="p-2">{t('pay.person')}</th><th className="p-2">{t('pay.earnings')}</th><th className="p-2">{t('pay.deductions')}</th>
                <th className="p-2">{t('pay.net')}</th><th className="p-2">{t('pay.cost')}</th><th className="p-2"></th>
              </tr>
            </thead>
            <tbody>
              {p.results.map((r) => (
                <React.Fragment key={r.employeeId}>
                  <tr className="border-t border-white/5 cursor-pointer" onClick={() => setOpenRow(openRow === r.employeeId ? null : r.employeeId)}>
                    <td className="p-2 font-semibold">
                      {openRow === r.employeeId ? <ChevronDown size={12} className="inline" /> : <ChevronRight size={12} className="inline" />} {r.name}
                      {r.excluded && <span className="block text-[10px] text-[rgb(var(--muted))]">{r.excluded}</span>}
                      {r.missing.length > 0 && <span className="block text-[10px] text-amber-400">{t('pay.personMissing', { list: missText(t, r.missing) })}</span>}
                    </td>
                    <td className="p-2">{formatCop(r.totals.earningsMinor)}</td>
                    <td className="p-2">{formatCop(r.totals.deductionsMinor)}</td>
                    <td className="p-2 font-bold">{formatCop(r.totals.netMinor)}</td>
                    <td className="p-2">{formatCop(r.totals.employerCostMinor)}</td>
                    <td className="p-2">{!r.excluded && !r.missing.length && <a onClick={(x) => x.stopPropagation()} href={`/api/admin/payroll/periods/${id}/payslips/${r.employeeId}.pdf`} target="_blank" rel="noreferrer" className="underline">{t('pay.payslip')}</a>}</td>
                  </tr>
                  {openRow === r.employeeId && (
                    <tr><td colSpan={6} className="p-2"><Lines r={r} /></td></tr>
                  )}
                </React.Fragment>
              ))}
              <tr className="border-t border-white/20 font-bold">
                <td className="p-2">{t('pay.total')}</td><td className="p-2">{formatCop(sum('earningsMinor'))}</td><td className="p-2">{formatCop(sum('deductionsMinor'))}</td>
                <td className="p-2">{formatCop(sum('netMinor'))}</td><td className="p-2">{formatCop(sum('employerCostMinor'))}</td><td />
              </tr>
            </tbody>
          </table>
        </div>
      )}

      <Novelties d={d} editable={editable} name={name} onChange={load} />
      <Absences d={d} editable={editable} name={name} onChange={load} />
      {p.results.length > 0 && <Compare id={id} d={d} onChange={load} />}

      {p.history.length > 0 && (
        <section className="space-y-1">
          <h3 className="text-sm font-bold">{t('pay.history')}</h3>
          {p.history.map((x, i) => <p key={i} className="text-[11px] text-[rgb(var(--muted))]">{x.at.slice(0, 16).replace('T', ' ')} · {t(`pay.st_${x.from}`)} → {t(`pay.st_${x.to}`)}{x.reason && ` · ${x.reason}`}</p>)}
        </section>
      )}
    </div>
  );
};

const GROUPS: Line['group'][] = ['earning', 'deduction', 'employer', 'provision'];
const Lines: React.FC<{ r: Result }> = ({ r }) => {
  const { t } = useApp();
  return (
    <div className="space-y-3 rounded-xl bg-white/5 p-3">
      {GROUPS.map((g) => (
        <div key={g} className="space-y-1">
          <p className="text-[11px] font-bold text-[rgb(var(--primary))]">{t(`pay.g_${g}`)}</p>
          {r.lines.filter((l) => l.group === g).map((l, i) => (
            <div key={i} className="flex justify-between gap-4">
              <span><b>{l.label}</b><span className="block text-[10px] text-[rgb(var(--muted))]">{l.formula}</span></span>
              <span className="whitespace-nowrap">{formatCop(l.amountMinor)}</span>
            </div>
          ))}
        </div>
      ))}
      <p className="text-[10px] text-[rgb(var(--muted))]">{t('pay.ibc', { v: formatCop(r.ibcMinor), d: r.activeDays })}</p>
      {r.notes.map((n, i) => <p key={i} className="text-[10px] text-amber-300">• {n}</p>)}
    </div>
  );
};

const DAY_KINDS = ['sick_leave', 'work_accident', 'paid_leave', 'unpaid_leave', 'vacation'];
const Novelties: React.FC<{ d: Detail; editable: boolean; name: (id: string) => string; onChange: () => void }> = ({ d, editable, name, onChange }) => {
  const { t } = useApp();
  const [f, setF] = useState({ employeeId: '', kind: 'sick_leave', days: '', amount: '', salary: false, support: '', description: '' });
  const [err, setErr] = useState<string | null>(null);
  const isDays = DAY_KINDS.includes(f.kind);
  return (
    <section className="space-y-2">
      <h3 className="text-sm font-bold">{t('pay.novelties')}</h3>
      <p className="text-[11px] text-[rgb(var(--muted))]">{t('pay.noveltiesHint')}</p>
      {d.novelties.map((n) => (
        <div key={n.id} className="flex justify-between items-center rounded-lg bg-white/5 px-3 py-2 text-xs">
          <span><b>{name(n.employeeId)}</b> · {t(`pay.k_${n.kind}`)} · {n.days ? t('pay.nDays', { n: n.days }) : formatCop(n.amountMinor || 0)}{n.kind === 'bonus' && ` · ${n.salary ? t('pay.salarial') : t('pay.nonSalarial')}`} · {t('pay.support')}: {n.support}</span>
          {editable && <button onClick={async () => { await fetch(`/api/admin/payroll/novelties/${n.id}`, { method: 'DELETE' }); onChange(); }} className="text-[rgb(var(--muted))]">×</button>}
        </div>
      ))}
      {editable && (
        <div className="grid sm:grid-cols-6 gap-2 items-end">
          <select className={field} value={f.employeeId} onChange={(x) => setF({ ...f, employeeId: x.target.value })}>
            <option value="">{t('pay.person')}</option>
            {d.employees.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
          </select>
          <select className={field} value={f.kind} onChange={(x) => setF({ ...f, kind: x.target.value })}>
            {['sick_leave', 'work_accident', 'paid_leave', 'unpaid_leave', 'vacation', 'bonus', 'loan', 'deduction'].map((k) => <option key={k} value={k}>{t(`pay.k_${k}`)}</option>)}
          </select>
          {isDays ? (
            <input className={field} inputMode="decimal" placeholder={t('pay.days')} value={f.days} onChange={(x) => setF({ ...f, days: x.target.value })} />
          ) : (
            <input className={field} inputMode="numeric" placeholder={t('pay.amount')} value={f.amount} onChange={(x) => setF({ ...f, amount: x.target.value })} />
          )}
          <input className={field} placeholder={t('pay.supportPh')} value={f.support} onChange={(x) => setF({ ...f, support: x.target.value })} />
          {f.kind === 'bonus' ? (
            <label className="text-xs flex items-center gap-1"><input type="checkbox" checked={f.salary} onChange={(x) => setF({ ...f, salary: x.target.checked })} /> {t('pay.salarial')}</label>
          ) : (
            <input className={field} placeholder={t('pay.description')} value={f.description} onChange={(x) => setF({ ...f, description: x.target.value })} />
          )}
          <button
            disabled={!f.employeeId || f.support.trim().length < 3}
            onClick={async () => {
              const body = { employeeId: f.employeeId, kind: f.kind, support: f.support, description: f.description || undefined, ...(isDays ? { days: Number(f.days.replace(',', '.')) } : { amountMinor: pesosToMinor(f.amount), salary: f.salary }) };
              const r = await sendJson(`/api/admin/payroll/periods/${d.period.id}/novelties`, body);
              setErr(r.ok ? null : t(errKey(r.error)));
              if (r.ok) setF({ ...f, days: '', amount: '', support: '', description: '' });
              onChange();
            }}
            className={ghost}
          >
            {t('pay.add')}
          </button>
        </div>
      )}
      {err && <p className="text-xs text-[rgb(var(--accent))]">{err}</p>}
    </section>
  );
};

const Absences: React.FC<{ d: Detail; editable: boolean; name: (id: string) => string; onChange: () => void }> = ({ d, editable, name, onChange }) => {
  const { t } = useApp();
  const [reason, setReason] = useState('');
  const toggle = async (shiftId: string, excused: boolean) => {
    await sendJson(`/api/admin/payroll/periods/${d.period.id}/excuse`, { shiftId, excused, reason });
    onChange();
  };
  if (!d.absences.length && !d.excused.length) return null;
  return (
    <section className="space-y-2">
      <h3 className="text-sm font-bold">{t('pay.absences')}</h3>
      <p className="text-[11px] text-[rgb(var(--muted))]">{t('pay.absencesHint')}</p>
      {editable && <input className={`${field} max-w-sm`} placeholder={t('pay.excuseReason')} value={reason} onChange={(x) => setReason(x.target.value)} />}
      {d.absences.map((a) => (
        <div key={a.shiftId} className="flex justify-between items-center rounded-lg bg-white/5 px-3 py-2 text-xs">
          <span>{name(a.employeeId)} · {a.date} · {Math.round(a.minutes / 6) / 10} h</span>
          {editable && <button disabled={reason.trim().length < 5} onClick={() => toggle(a.shiftId, true)} className={ghost}>{t('pay.excuse')}</button>}
        </div>
      ))}
      {d.excused.map((a) => (
        <div key={a.shiftId} className="flex justify-between items-center rounded-lg px-3 py-2 text-xs text-[rgb(var(--muted))]">
          <span>{name(a.employeeId)} · {a.date} · {t('pay.excused')}</span>
          {editable && <button disabled={reason.trim().length < 5} onClick={() => toggle(a.shiftId, false)} className={ghost}>{t('pay.unexcuse')}</button>}
        </div>
      ))}
    </section>
  );
};

/** The parallel trial: type the accountant's figures, explain every difference. */
const Compare: React.FC<{ id: string; d: Detail; onChange: () => void }> = ({ id, d, onChange }) => {
  const { t } = useApp();
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [notes, setNotes] = useState<Record<string, string>>({});
  const rows = d.compare.rows;
  const people = [...new Set(rows.map((r) => r.employeeId))];
  const save = async (employeeId: string) => {
    const values: Record<string, number> = {};
    for (const r of rows.filter((x) => x.employeeId === employeeId)) {
      const k = `${employeeId}:${r.code}`;
      const v = draft[k] ?? (r.theirsMinor === null ? '' : String(r.theirsMinor));
      if (v.trim() !== '') values[r.code] = pesosToMinor(v);
    }
    await sendJson(`/api/admin/payroll/periods/${id}/parallel`, { employeeId, values }, 'PUT');
    onChange();
  };
  return (
    <section className="space-y-2">
      <h3 className="text-sm font-bold">{t('pay.compare')}</h3>
      <p className="text-[11px] text-[rgb(var(--muted))]">{t('pay.compareHint')}</p>
      {d.compare.compared && <p className={`text-xs ${d.compare.allClear ? 'text-[rgb(var(--jade))]' : 'text-amber-400'}`}>{d.compare.allClear ? t('pay.allClear') : t('pay.notAllClear')}</p>}
      {people.map((pid) => (
        <div key={pid} className="card-lacquer rounded-xl p-3 space-y-1 text-xs">
          <p className="font-bold">{rows.find((r) => r.employeeId === pid)?.name}</p>
          <div className="grid grid-cols-[1fr_110px_110px_90px_1fr] gap-2 text-[10px] text-[rgb(var(--muted))]">
            <span>{t('pay.line')}</span><span>{t('pay.ours')}</span><span>{t('pay.theirs')}</span><span>{t('pay.diff')}</span><span>{t('pay.explanation')}</span>
          </div>
          {rows.filter((r) => r.employeeId === pid).map((r) => {
            const k = `${pid}:${r.code}`;
            return (
              <div key={k} className="grid grid-cols-[1fr_110px_110px_90px_1fr] gap-2 items-center">
                <span>{r.label}</span>
                <span>{formatCop(r.oursMinor)}</span>
                <input className={field} inputMode="numeric" value={draft[k] ?? (r.theirsMinor === null ? '' : String(r.theirsMinor))} onChange={(x) => setDraft({ ...draft, [k]: x.target.value })} />
                <span className={r.diffMinor ? 'text-amber-400' : ''}>{r.diffMinor === null ? '—' : formatCop(r.diffMinor)}</span>
                {r.diffMinor ? (
                  <input
                    className={field}
                    value={notes[k] ?? r.note}
                    onChange={(x) => setNotes({ ...notes, [k]: x.target.value })}
                    onBlur={async () => {
                      if ((notes[k] ?? r.note) !== r.note) {
                        await sendJson(`/api/admin/payroll/periods/${id}/parallel-note`, { key: k, note: notes[k] }, 'PUT');
                        onChange();
                      }
                    }}
                  />
                ) : <span />}
              </div>
            );
          })}
          <button onClick={() => save(pid)} className={ghost}>{t('pay.saveTheirs')}</button>
        </div>
      ))}
    </section>
  );
};

interface ParamSet { id: string; validFrom: string; values: Record<string, unknown>; source: string }
const Params: React.FC = () => {
  const { t, can } = useApp();
  const [sets, setSets] = useState<ParamSet[]>([]);
  const [keys, setKeys] = useState<string[]>([]);
  const [currentId, setCurrentId] = useState<string | null>(null);
  const [draft, setDraft] = useState<{ validFrom: string; source: string; values: Record<string, string> } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const load = useCallback(async () => {
    const r = await fetch('/api/admin/payroll/params');
    if (!r.ok) return;
    const d = await r.json();
    setSets(d.sets);
    setKeys(d.keys);
    setCurrentId(d.currentId);
  }, []);
  useEffect(() => {
    load();
  }, [load]);
  const show = (k: string, v: unknown) => {
    if (v === null || v === undefined) return <span className="text-amber-400">{t('pay.empty')}</span>;
    if (k.endsWith('Minor')) return formatCop(v as number);
    if (Array.isArray(v)) return v.map((x) => (x === null ? '—' : String(x))).join(' / ');
    if (typeof v === 'boolean') return v ? t('pay.yes') : t('pay.no');
    return String(v);
  };
  const toText = (k: string, v: unknown) => (v === null || v === undefined ? '' : k.endsWith('Minor') ? String(v) : Array.isArray(v) ? v.join(';') : String(v));
  const fromText = (k: string, s: string) => {
    if (s.trim() === '') return k === 'arlPctByLevel' ? [null, null, null, null, null] : null;
    if (k === 'employerExonerated') return s === 'true';
    if (k === 'arlPctByLevel') return s.split(';').map((x) => (x.trim() === '' ? null : Number(x.replace(',', '.'))));
    if (k.endsWith('Minor')) return pesosToMinor(s);
    return Number(s.replace(',', '.'));
  };
  const current = sets.find((s) => s.id === currentId);
  return (
    <div className="space-y-3">
      <p className="text-[11px] text-[rgb(var(--muted))]">{t('pay.paramsHint')}</p>
      <div className="overflow-x-auto">
        <table className="text-xs">
          <thead>
            <tr className="text-left text-[rgb(var(--muted))]">
              <th className="p-2">{t('pay.value')}</th>
              {sets.map((s) => <th key={s.id} className={`p-2 ${s.id === currentId ? 'text-[rgb(var(--primary))]' : ''}`}>{s.validFrom}{s.id === currentId && ` · ${t('pay.inForce')}`}</th>)}
            </tr>
          </thead>
          <tbody>
            {keys.map((k) => (
              <tr key={k} className="border-t border-white/5">
                <td className="p-2 font-semibold">{t(`pay.p_${k}`)}</td>
                {sets.map((s) => <td key={s.id} className="p-2 whitespace-nowrap">{show(k, s.values[k])}</td>)}
              </tr>
            ))}
            <tr className="border-t border-white/5 align-top">
              <td className="p-2 font-semibold">{t('pay.source')}</td>
              {sets.map((s) => <td key={s.id} className="p-2 text-[10px] text-[rgb(var(--muted))] max-w-xs">{s.source}</td>)}
            </tr>
          </tbody>
        </table>
      </div>
      {can('payroll:approve') && !draft && (
        <button onClick={() => setDraft({ validFrom: '', source: '', values: Object.fromEntries(keys.map((k) => [k, toText(k, current?.values[k])])) })} className={ghost}>{t('pay.newParams')}</button>
      )}
      {draft && (
        <div className="card-lacquer rounded-xl p-3 space-y-2">
          <div className="grid sm:grid-cols-3 lg:grid-cols-4 gap-2">
            <label className="text-[10px] text-[rgb(var(--muted))]">{t('pay.validFrom')}<input type="date" className={field} value={draft.validFrom} onChange={(x) => setDraft({ ...draft, validFrom: x.target.value })} /></label>
            {keys.map((k) => (
              <label key={k} className="text-[10px] text-[rgb(var(--muted))]">
                {t(`pay.p_${k}`)}
                {k === 'employerExonerated' ? (
                  <select className={field} value={draft.values[k]} onChange={(x) => setDraft({ ...draft, values: { ...draft.values, [k]: x.target.value } })}>
                    <option value="">{t('pay.empty')}</option><option value="true">{t('pay.yes')}</option><option value="false">{t('pay.no')}</option>
                  </select>
                ) : (
                  <input className={field} value={draft.values[k]} placeholder={k === 'arlPctByLevel' ? '0,522;1,044;…' : ''} onChange={(x) => setDraft({ ...draft, values: { ...draft.values, [k]: x.target.value } })} />
                )}
              </label>
            ))}
          </div>
          <input className={field} placeholder={t('pay.sourcePh')} value={draft.source} onChange={(x) => setDraft({ ...draft, source: x.target.value })} />
          {err && <p className="text-xs text-[rgb(var(--accent))]">{err}</p>}
          <div className="flex gap-2">
            <button
              disabled={!draft.validFrom || draft.source.trim().length < 5}
              onClick={async () => {
                const values = Object.fromEntries(keys.map((k) => [k, fromText(k, draft.values[k] || '')]));
                const r = await sendJson('/api/admin/payroll/params', { validFrom: draft.validFrom, source: draft.source, values });
                if (!r.ok) return setErr(t(errKey(r.error)));
                setErr(null);
                setDraft(null);
                load();
              }}
              className={primary}
            >
              {t('pay.save')}
            </button>
            <button onClick={() => setDraft(null)} className={ghost}>{t('pay.cancel')}</button>
          </div>
        </div>
      )}
    </div>
  );
};

const Termination: React.FC = () => {
  const { t } = useApp();
  const [staff, setStaff] = useState<EmployeeRow[]>([]);
  const [drafts, setDrafts] = useState<{ id: string; employeeId: string; createdAt: string; input: any; result: { lines: Line[]; totalMinor: number; notes: string[]; missing: string[] } }[]>([]);
  const [f, setF] = useState({ employeeId: '', endDate: todayLocal(), reason: 'resignation', paidThrough: '', vacationDaysTaken: '0', contractEndDate: '' });
  const [err, setErr] = useState<string | null>(null);
  const load = useCallback(async () => {
    const [a, b] = await Promise.all([fetch('/api/admin/staff'), fetch('/api/admin/payroll/terminations')]);
    if (a.ok) setStaff((await a.json()).employees.filter((e: EmployeeRow) => !e.erased));
    if (b.ok) setDrafts((await b.json()).drafts);
  }, []);
  useEffect(() => {
    load();
  }, [load]);
  const name = (id: string) => staff.find((e) => e.id === id)?.name || '—';
  return (
    <div className="space-y-3">
      <p className="rounded-xl border border-amber-500/30 bg-amber-950/20 p-3 text-xs text-amber-300">{t('pay.terminationHint')}</p>
      <div className="card-lacquer rounded-xl p-3 grid sm:grid-cols-4 gap-2 items-end">
        <select className={field} value={f.employeeId} onChange={(x) => setF({ ...f, employeeId: x.target.value })}>
          <option value="">{t('pay.person')}</option>
          {staff.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
        </select>
        <select className={field} value={f.reason} onChange={(x) => setF({ ...f, reason: x.target.value })}>
          {['resignation', 'just_cause', 'without_just_cause', 'end_of_term', 'mutual'].map((r) => <option key={r} value={r}>{t(`pay.r_${r}`)}</option>)}
        </select>
        <label className="text-[10px] text-[rgb(var(--muted))]">{t('pay.endDate')}<input type="date" className={field} value={f.endDate} onChange={(x) => setF({ ...f, endDate: x.target.value })} /></label>
        <label className="text-[10px] text-[rgb(var(--muted))]">{t('pay.paidThrough')}<input type="date" className={field} value={f.paidThrough} onChange={(x) => setF({ ...f, paidThrough: x.target.value })} /></label>
        <label className="text-[10px] text-[rgb(var(--muted))]">{t('pay.vacationTaken')}<input className={field} inputMode="decimal" value={f.vacationDaysTaken} onChange={(x) => setF({ ...f, vacationDaysTaken: x.target.value })} /></label>
        <label className="text-[10px] text-[rgb(var(--muted))]">{t('pay.contractEnd')}<input type="date" className={field} value={f.contractEndDate} onChange={(x) => setF({ ...f, contractEndDate: x.target.value })} /></label>
        <button
          disabled={!f.employeeId || !f.paidThrough}
          onClick={async () => {
            const r = await sendJson('/api/admin/payroll/terminations', { ...f, vacationDaysTaken: Number(f.vacationDaysTaken.replace(',', '.')) || 0, contractEndDate: f.contractEndDate || null });
            setErr(r.ok ? null : t(errKey(r.error)));
            load();
          }}
          className={primary}
        >
          {t('pay.computeDraft')}
        </button>
      </div>
      {err && <p className="text-xs text-[rgb(var(--accent))]">{err}</p>}
      {drafts.map((dr) => (
        <div key={dr.id} className="card-lacquer rounded-xl p-3 text-xs space-y-1">
          <p className="font-bold">{name(dr.employeeId)} · {dr.input.endDate} · {t(`pay.r_${dr.input.reason}`)} · <span className="text-amber-300">{t('pay.draftLabel')}</span></p>
          {dr.result.missing.length > 0 && <p className="text-amber-400">{t('pay.personMissing', { list: missText(t, dr.result.missing) })}</p>}
          {dr.result.lines.map((l, i) => (
            <div key={i} className="flex justify-between gap-4"><span><b>{l.label}</b><span className="block text-[10px] text-[rgb(var(--muted))]">{l.formula}</span></span><span>{formatCop(l.amountMinor)}</span></div>
          ))}
          {dr.result.lines.length > 0 && <p className="font-bold text-right">{t('pay.total')}: {formatCop(dr.result.totalMinor)}</p>}
          {dr.result.notes.map((n, i) => <p key={i} className="text-[10px] text-amber-300">• {n}</p>)}
        </div>
      ))}
    </div>
  );
};
