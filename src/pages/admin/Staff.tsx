import React, { useCallback, useEffect, useState } from 'react';
import { useApp } from '../../context/AppContext';
import { field, chip } from './Pos';
import { KeyRound, Lock, Plus, Users } from 'lucide-react';

export interface EmployeeRow {
  id: string;
  name: string;
  position: string;
  contractType: string;
  startDate: string;
  endDate: string | null;
  active: boolean;
  hasPin: boolean;
  doc: string | null;
  account: string | null;
  hasSensitive: boolean;
  erased: boolean;
}

export async function sendJson(url: string, body: unknown, method = 'POST') {
  const r = await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const d = await r.json().catch(() => ({}));
  return { ok: r.ok, error: d.error as string | undefined, data: d };
}

const primary = 'px-4 py-2 rounded-xl bg-[rgb(var(--primary))] text-[rgb(var(--on-primary))] text-xs font-bold disabled:opacity-40';
const ghost = 'px-3 py-1.5 rounded-xl border border-white/15 text-xs font-semibold disabled:opacity-40';
const today = () => new Date(Date.now() - 5 * 3600_000).toISOString().slice(0, 10);

/** The staff file: who works here, their PIN for the clock and, for the admin only, the protected personal data. */
export const Staff: React.FC = () => {
  const { t, can } = useApp();
  const [rows, setRows] = useState<EmployeeRow[]>([]);
  const [types, setTypes] = useState<string[]>([]);
  const [pii, setPii] = useState(true);
  const [showInactive, setShowInactive] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const [pinShown, setPinShown] = useState<{ name: string; pin: string } | null>(null);
  const [codeShown, setCodeShown] = useState<{ name: string; code: string } | null>(null);
  const canManage = can('staff:manage');
  const canSensitive = can('staff:sensitive');
  const canPayroll = can('payroll:manage');
  const newCode = async (e: EmployeeRow) => {
    const r = await sendJson(`/api/admin/staff/${e.id}/portal-code`, {});
    if (r.ok) setCodeShown({ name: e.name, code: r.data.code });
  };

  const load = useCallback(async () => {
    const r = await fetch('/api/admin/staff');
    if (!r.ok) return;
    const d = await r.json();
    setRows(d.employees);
    setTypes(d.contractTypes);
    setPii(d.piiAvailable);
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  const visible = rows.filter((r) => (showInactive ? true : r.active));
  const newPin = async (e: EmployeeRow) => {
    const r = await sendJson(`/api/admin/staff/${e.id}/pin`, {});
    if (r.ok) setPinShown({ name: e.name, pin: r.data.pin });
    load();
  };

  return (
    <div className="p-6 space-y-6 max-w-5xl">
      <header className="space-y-1">
        <h1 className="font-display text-2xl font-bold flex items-center gap-2">
          <Users size={20} className="text-[rgb(var(--primary))]" /> {t('staff.title')}
        </h1>
        <p className="text-xs text-[rgb(var(--muted))]">{t('staff.subtitle')}</p>
      </header>

      {canSensitive && !pii && <p className="rounded-xl border border-amber-500/30 bg-amber-950/20 p-3 text-xs text-amber-300">{t('staff.piiMissing')}</p>}

      {pinShown && (
        <div className="rounded-2xl border border-[rgb(var(--primary))]/40 p-4 text-sm space-y-1">
          <p>{t('staff.pinFor', { name: pinShown.name })}</p>
          <p className="font-mono text-3xl tracking-[0.4em]">{pinShown.pin}</p>
          <p className="text-[11px] text-[rgb(var(--muted))]">{t('staff.pinOnce')}</p>
          <button onClick={() => setPinShown(null)} className={ghost}>{t('staff.pinDone')}</button>
        </div>
      )}

      {codeShown && (
        <div className="rounded-2xl border border-[rgb(var(--primary))]/40 p-4 text-sm space-y-1">
          <p>{t('staff.codeFor', { name: codeShown.name })}</p>
          <p className="font-mono text-2xl tracking-[0.2em]">{codeShown.code}</p>
          <p className="text-[11px] text-[rgb(var(--muted))]">{t('staff.codeHint')}</p>
          <button onClick={() => setCodeShown(null)} className={ghost}>{t('staff.pinDone')}</button>
        </div>
      )}

      <div className="flex items-center gap-2">
        <button onClick={() => setShowInactive(false)} className={chip(!showInactive)}>{t('staff.active')}</button>
        <button onClick={() => setShowInactive(true)} className={chip(showInactive)}>{t('staff.all')}</button>
      </div>

      {visible.length === 0 && <p className="text-sm text-[rgb(var(--muted))]">{t('staff.empty')}</p>}
      <div className="space-y-2">
        {visible.map((e) => (
          <div key={e.id} className="card-lacquer rounded-2xl p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="font-semibold">{e.name} {!e.active && <span className="text-[10px] text-[rgb(var(--muted))]">· {t('staff.inactive')}</span>}</p>
                <p className="text-[11px] text-[rgb(var(--muted))]">
                  {e.position} · {t(`staff.ct_${e.contractType}`)} · {t('staff.since', { d: e.startDate })}
                  {e.doc && ` · ${t('staff.doc')} ${e.doc}`}
                  {e.account && ` · ${t('staff.account')} ${e.account}`}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                {!e.hasPin && e.active && <span className="text-[10px] text-amber-400 self-center">{t('staff.noPin')}</span>}
                {canManage && !e.erased && <button onClick={() => newPin(e)} className={ghost}><KeyRound size={12} className="inline mr-1" />{e.hasPin ? t('staff.resetPin') : t('staff.makePin')}</button>}
                {canPayroll && !e.erased && <button onClick={() => newCode(e)} className={ghost}>{t('staff.portalCode')}</button>}
                {(canManage || canSensitive) && !e.erased && <button onClick={() => setOpen(open === e.id ? null : e.id)} className={ghost}>{open === e.id ? t('staff.close') : t('staff.edit')}</button>}
              </div>
            </div>
            {open === e.id && (
              <div className="space-y-4 border-t border-white/10 pt-3">
                {canManage && <BaseForm e={e} types={types} onDone={() => { setOpen(null); load(); }} />}
                {canSensitive && <SensitiveForm e={e} pii={pii} onDone={load} />}
                {canSensitive && !e.active && <EraseForm e={e} onDone={() => { setOpen(null); load(); }} />}
              </div>
            )}
          </div>
        ))}
      </div>

      {canManage && <BaseForm types={types} onDone={load} />}
    </div>
  );
};

const BaseForm: React.FC<{ e?: EmployeeRow; types: string[]; onDone: () => void }> = ({ e, types, onDone }) => {
  const { t } = useApp();
  const [f, setF] = useState({ name: e?.name || '', position: e?.position || '', contractType: e?.contractType || 'informal', startDate: e?.startDate || today(), endDate: e?.endDate || '' });
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    const body = { ...f, endDate: f.endDate || null };
    const r = e ? await sendJson(`/api/admin/staff/${e.id}`, body, 'PATCH') : await sendJson('/api/admin/staff', body);
    setBusy(false);
    if (!r.ok) return setErr(t('staff.saveError'));
    setErr(null);
    if (!e) setF({ name: '', position: '', contractType: 'informal', startDate: today(), endDate: '' });
    onDone();
  };
  const toggle = async () => {
    if (!e) return;
    await sendJson(`/api/admin/staff/${e.id}`, { active: !e.active, endDate: e.active ? f.endDate || today() : null }, 'PATCH');
    onDone();
  };
  return (
    <div className={e ? 'space-y-2' : 'card-lacquer rounded-2xl p-4 space-y-2'}>
      <p className="text-xs font-bold flex items-center gap-1">{!e && <Plus size={12} />}{e ? t('staff.basic') : t('staff.new')}</p>
      <div className="grid sm:grid-cols-2 lg:grid-cols-5 gap-2">
        <input className={field} placeholder={t('staff.name')} value={f.name} onChange={(x) => setF({ ...f, name: x.target.value })} />
        <input className={field} placeholder={t('staff.position')} value={f.position} onChange={(x) => setF({ ...f, position: x.target.value })} />
        <select className={field} value={f.contractType} onChange={(x) => setF({ ...f, contractType: x.target.value })}>
          {types.map((c) => <option key={c} value={c}>{t(`staff.ct_${c}`)}</option>)}
        </select>
        <label className="text-[10px] text-[rgb(var(--muted))]">{t('staff.start')}<input type="date" className={field} value={f.startDate} onChange={(x) => setF({ ...f, startDate: x.target.value })} /></label>
        <label className="text-[10px] text-[rgb(var(--muted))]">{t('staff.end')}<input type="date" className={field} value={f.endDate} onChange={(x) => setF({ ...f, endDate: x.target.value })} /></label>
      </div>
      {f.contractType === 'informal' && <p className="text-[11px] text-amber-400">{t('staff.informalNote')}</p>}
      {err && <p className="text-xs text-[rgb(var(--accent))]">{err}</p>}
      <div className="flex gap-2">
        <button disabled={busy || f.name.trim().length < 2 || f.position.trim().length < 2} onClick={save} className={primary}>{e ? t('staff.save') : t('staff.add')}</button>
        {e && <button onClick={toggle} className={ghost}>{e.active ? t('staff.deactivate') : t('staff.reactivate')}</button>}
      </div>
    </div>
  );
};

type Sensitive = Record<string, string | number | undefined>;
const TEXT_FIELDS = ['docNumber', 'eps', 'pensionFund', 'arl', 'ccf', 'bank', 'accountNumber', 'phone', 'emergencyContact'] as const;

const SensitiveForm: React.FC<{ e: EmployeeRow; pii: boolean; onDone: () => void }> = ({ e, pii, onDone }) => {
  const { t } = useApp();
  const [data, setData] = useState<Sensitive | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  if (!data) {
    return (
      <button
        disabled={!pii && !e.hasSensitive}
        onClick={async () => {
          const r = await fetch(`/api/admin/staff/${e.id}/sensitive`);
          const d = await r.json().catch(() => ({}));
          if (!r.ok) return setMsg(d.error === 'PII_KEY_MISSING' ? t('staff.piiMissing') : t('staff.saveError'));
          setData(d.sensitive || {});
        }}
        className={ghost}
      >
        <Lock size={12} className="inline mr-1" />{t('staff.showSensitive')}
        {msg && <span className="ml-2 text-[rgb(var(--accent))]">{msg}</span>}
      </button>
    );
  }
  const set = (k: string, v: string | number | undefined) => setData({ ...data, [k]: v === '' ? undefined : v });
  const save = async () => {
    const body: Sensitive = {};
    for (const [k, v] of Object.entries(data)) if (v !== undefined && v !== '') body[k] = v;
    const r = await sendJson(`/api/admin/staff/${e.id}/sensitive`, body, 'PUT');
    setMsg(r.ok ? t('staff.saved') : r.error === 'PII_KEY_MISSING' ? t('staff.piiMissing') : t('staff.saveError'));
    if (r.ok) onDone();
  };
  // COP minor units are whole pesos.
  const pesos = (minor: unknown) => (typeof minor === 'number' ? String(Math.round(minor)) : '');
  return (
    <div className="space-y-2 rounded-xl border border-white/10 p-3">
      <p className="text-xs font-bold flex items-center gap-1"><Lock size={12} /> {t('staff.sensitive')}</p>
      <p className="text-[11px] text-[rgb(var(--muted))]">{t('staff.sensitiveHint')}</p>
      <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-2">
        <select className={field} value={String(data.docType || '')} onChange={(x) => set('docType', x.target.value)}>
          <option value="">{t('staff.docType')}</option>
          {['CC', 'CE', 'PPT', 'PP', 'TI'].map((d) => <option key={d}>{d}</option>)}
        </select>
        <select className={field} value={String(data.payKind || '')} onChange={(x) => set('payKind', x.target.value)}>
          <option value="">{t('staff.payKind')}</option>
          <option value="monthly">{t('staff.pay_monthly')}</option>
          <option value="hourly">{t('staff.pay_hourly')}</option>
        </select>
        <input className={field} inputMode="numeric" placeholder={t('staff.salary')} value={pesos(data.salaryMinor)} onChange={(x) => set('salaryMinor', x.target.value ? Number(x.target.value.replace(/\D/g, '')) : undefined)} />
        <input className={field} inputMode="numeric" placeholder={t('staff.hourly')} value={pesos(data.hourlyMinor)} onChange={(x) => set('hourlyMinor', x.target.value ? Number(x.target.value.replace(/\D/g, '')) : undefined)} />
        <select className={field} value={String(data.arlRiskLevel || '')} onChange={(x) => set('arlRiskLevel', x.target.value ? Number(x.target.value) : undefined)}>
          <option value="">{t('staff.arlRisk')}</option>
          {[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{t('staff.riskN', { n })}</option>)}
        </select>
        <select className={field} value={String(data.accountType || '')} onChange={(x) => set('accountType', x.target.value)}>
          <option value="">{t('staff.accountType')}</option>
          {['savings', 'checking', 'nequi', 'daviplata'].map((a) => <option key={a} value={a}>{t(`staff.acc_${a}`)}</option>)}
        </select>
        {TEXT_FIELDS.map((k) => (
          <input key={k} className={field} placeholder={t(`staff.f_${k}`)} value={String(data[k] ?? '')} onChange={(x) => set(k, x.target.value)} />
        ))}
      </div>
      {msg && <p className="text-xs">{msg}</p>}
      <button disabled={!pii} onClick={save} className={primary}>{t('staff.saveSensitive')}</button>
    </div>
  );
};

const EraseForm: React.FC<{ e: EmployeeRow; onDone: () => void }> = ({ e, onDone }) => {
  const { t } = useApp();
  const [reason, setReason] = useState('');
  const [sure, setSure] = useState(false);
  return (
    <div className="space-y-2 rounded-xl border border-[rgb(var(--accent))]/30 p-3">
      <p className="text-xs font-bold">{t('staff.erase')}</p>
      <p className="text-[11px] text-[rgb(var(--muted))]">{t('staff.eraseHint')}</p>
      <input className={field} placeholder={t('staff.reason')} value={reason} onChange={(x) => setReason(x.target.value)} />
      <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={sure} onChange={(x) => setSure(x.target.checked)} /> {t('staff.eraseSure', { name: e.name })}</label>
      <button
        disabled={!sure || reason.trim().length < 5}
        onClick={async () => {
          await sendJson(`/api/admin/staff/${e.id}/erase`, { reason });
          onDone();
        }}
        className="px-4 py-2 rounded-xl bg-[rgb(var(--accent))] text-white text-xs font-bold disabled:opacity-40"
      >
        {t('staff.eraseDo')}
      </button>
    </div>
  );
};
