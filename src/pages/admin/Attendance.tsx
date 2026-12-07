import React, { useCallback, useEffect, useState } from 'react';
import { useApp } from '../../context/AppContext';
import { field, chip } from './Pos';
import { sendJson, type EmployeeRow } from './Staff';
import { Clock } from 'lucide-react';

const BUCKETS = ['ordinaryDay', 'ordinaryNight', 'holidayDay', 'holidayNight', 'overtimeDay', 'overtimeNight', 'overtimeHolidayDay', 'overtimeHolidayNight'] as const;
type Bucket = (typeof BUCKETS)[number];
type Tab = 'hours' | 'records' | 'devices' | 'params';
interface Entry { id: string; employeeId: string; clockIn: string; clockOut: string | null; source: string; voided?: boolean; corrections?: { at: string; reason: string }[] }
interface Person { employee: EmployeeRow; totals: Record<Bucket, number>; workedMinutes: number; open: number; missingParams: string[] }

const ATT_ERRORS = ['OUT_BEFORE_IN', 'FUTURE_ENTRY', 'REASON_REQUIRED', 'INVALID_ENTRY', 'ENTRY_NOT_FOUND', 'EMPLOYEE_NOT_FOUND', 'PARAMS_DATE_TAKEN', 'INVALID_PARAMS', 'HOLIDAY_EXISTS', 'INVALID_HOLIDAY'];
const errKey = (e?: string) => `att.err_${e && ATT_ERRORS.includes(e) ? e : 'generic'}`;
const primary = 'px-4 py-2 rounded-xl bg-[rgb(var(--primary))] text-[rgb(var(--on-primary))] text-xs font-bold disabled:opacity-40';
const ghost = 'px-3 py-1.5 rounded-xl border border-white/15 text-xs font-semibold disabled:opacity-40';
const todayLocal = () => new Date(Date.now() - 5 * 3600_000).toISOString().slice(0, 10);
const mondayOf = (iso: string) => {
  const d = new Date(`${iso}T12:00:00Z`);
  return new Date(d.getTime() - ((d.getUTCDay() + 6) % 7) * 86_400_000).toISOString().slice(0, 10);
};
/** ISO instant → "YYYY-MM-DDTHH:MM" in Bogotá (UTC−5, no daylight saving). */
const toLocal = (iso: string | null) => (iso ? new Date(Date.parse(iso) - 5 * 3600_000).toISOString().slice(0, 16) : '');
const show = (iso: string | null) => (iso ? toLocal(iso).replace('T', ' ') : '—');
const hrs = (m: number) => (Math.round((m / 60) * 100) / 100).toLocaleString('es-CO');

/** Hours worked by kind, clock records and their corrections, the clock devices and the legal parameters in force. */
export const Attendance: React.FC = () => {
  const { t, can } = useApp();
  const [tab, setTab] = useState<Tab>('hours');
  const [from, setFrom] = useState(mondayOf(todayLocal()));
  const [to, setTo] = useState(todayLocal());
  const tabs: Tab[] = ['hours', 'records', 'devices', 'params'];
  return (
    <div className="p-6 space-y-5 max-w-7xl">
      <header className="space-y-1">
        <h1 className="font-display text-2xl font-bold flex items-center gap-2">
          <Clock size={20} className="text-[rgb(var(--primary))]" /> {t('att.title')}
        </h1>
        <p className="text-xs text-[rgb(var(--muted))]">{t('att.subtitle')}</p>
      </header>
      <div className="flex flex-wrap gap-2">
        {tabs.map((x) => <button key={x} onClick={() => setTab(x)} className={chip(tab === x)}>{t(`att.tab_${x}`)}</button>)}
      </div>
      {(tab === 'hours' || tab === 'records') && (
        <div className="flex flex-wrap items-end gap-2">
          <label className="text-[10px] text-[rgb(var(--muted))]">{t('att.from')}<input type="date" className={field} value={from} onChange={(x) => setFrom(x.target.value)} /></label>
          <label className="text-[10px] text-[rgb(var(--muted))]">{t('att.to')}<input type="date" className={field} value={to} onChange={(x) => setTo(x.target.value)} /></label>
        </div>
      )}
      {(tab === 'hours' || tab === 'records') && <Report tab={tab} from={from} to={to} />}
      {tab === 'devices' && <Devices />}
      {tab === 'params' && <Params canEdit={can('labor:params')} />}
    </div>
  );
};

const Report: React.FC<{ tab: 'hours' | 'records'; from: string; to: string }> = ({ tab, from, to }) => {
  const { t } = useApp();
  const [data, setData] = useState<{ entries: Entry[]; people: Person[] } | null>(null);
  const [staff, setStaff] = useState<EmployeeRow[]>([]);
  const [err, setErr] = useState(false);
  const load = useCallback(async () => {
    const r = await fetch(`/api/admin/attendance?from=${from}&to=${to}`);
    setErr(!r.ok);
    if (r.ok) setData(await r.json());
  }, [from, to]);
  useEffect(() => {
    load();
  }, [load]);
  useEffect(() => {
    fetch('/api/admin/staff').then(async (r) => r.ok && setStaff((await r.json()).employees)).catch(() => {});
  }, []);
  if (err) return <p className="text-xs text-[rgb(var(--accent))]">{t('att.rangeError')}</p>;
  if (!data) return null;
  const name = (id: string) => staff.find((e) => e.id === id)?.name || data.people.find((p) => p.employee.id === id)?.employee.name || '—';

  if (tab === 'hours') {
    return (
      <div className="space-y-3">
        {data.people.length === 0 && <p className="text-sm text-[rgb(var(--muted))]">{t('att.noHours')}</p>}
        {data.people.length > 0 && (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="text-left text-[rgb(var(--muted))]">
                  <th className="p-2">{t('att.person')}</th>
                  <th className="p-2">{t('att.worked')}</th>
                  {BUCKETS.map((b) => <th key={b} className="p-2">{t(`att.b_${b}`)}</th>)}
                </tr>
              </thead>
              <tbody>
                {data.people.map((p) => (
                  <tr key={p.employee.id} className="border-t border-white/5">
                    <td className="p-2 font-semibold">
                      {p.employee.name}
                      {p.open > 0 && <span className="block text-[10px] text-amber-400">{t('att.open', { n: p.open })}</span>}
                      {p.missingParams.length > 0 && <span className="block text-[10px] text-[rgb(var(--accent))]">{t('att.missingParams')}</span>}
                    </td>
                    <td className="p-2 font-bold">{hrs(p.workedMinutes)}</td>
                    {BUCKETS.map((b) => <td key={b} className={`p-2 ${p.totals[b] ? '' : 'text-[rgb(var(--muted))]'}`}>{hrs(p.totals[b])}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <a href={`/api/admin/attendance/export.csv?from=${from}&to=${to}`} className={`${ghost} inline-block`}>{t('att.csv')}</a>
        <p className="text-[11px] text-[rgb(var(--muted))]">{t('att.hoursHint')}</p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <ManualEntry staff={staff.filter((e) => !e.erased)} onDone={load} />
      {data.entries.length === 0 && <p className="text-sm text-[rgb(var(--muted))]">{t('att.noEntries')}</p>}
      {[...data.entries].reverse().map((e) => <EntryRow key={e.id} e={e} name={name(e.employeeId)} onDone={load} />)}
    </div>
  );
};

const EntryRow: React.FC<{ e: Entry; name: string; onDone: () => void }> = ({ e, name, onDone }) => {
  const { t } = useApp();
  const [edit, setEdit] = useState(false);
  const [f, setF] = useState({ clockIn: toLocal(e.clockIn), clockOut: toLocal(e.clockOut), reason: '' });
  const [err, setErr] = useState<string | null>(null);
  const save = async (extra: Record<string, unknown> = {}) => {
    const body: Record<string, unknown> = { reason: f.reason, ...extra };
    if (!('voided' in extra)) {
      if (f.clockIn !== toLocal(e.clockIn)) body.clockIn = f.clockIn;
      if (f.clockOut !== toLocal(e.clockOut)) body.clockOut = f.clockOut || null;
    }
    const r = await sendJson(`/api/admin/attendance/${e.id}`, body, 'PATCH');
    if (!r.ok) return setErr(t(errKey(r.error)));
    setErr(null);
    setEdit(false);
    onDone();
  };
  return (
    <div className={`card-lacquer rounded-xl p-3 text-xs space-y-2 ${e.voided ? 'opacity-50' : ''}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span>
          <b>{name}</b> · {show(e.clockIn)} → {e.clockOut ? show(e.clockOut) : <span className="text-amber-400">{t('att.stillIn')}</span>}
          <span className="text-[rgb(var(--muted))]"> · {t(`att.src_${e.source}`)}{e.voided && ` · ${t('att.voided')}`}{e.corrections?.length ? ` · ${t('att.corrected', { n: e.corrections.length })}` : ''}</span>
        </span>
        <button onClick={() => setEdit(!edit)} className={ghost}>{edit ? t('att.close') : t('att.correct')}</button>
      </div>
      {e.corrections?.map((c, i) => <p key={i} className="text-[10px] text-[rgb(var(--muted))]">{show(c.at)} · {c.reason}</p>)}
      {edit && (
        <div className="grid sm:grid-cols-4 gap-2 items-end">
          <label className="text-[10px] text-[rgb(var(--muted))]">{t('att.in')}<input type="datetime-local" className={field} value={f.clockIn} onChange={(x) => setF({ ...f, clockIn: x.target.value })} /></label>
          <label className="text-[10px] text-[rgb(var(--muted))]">{t('att.out')}<input type="datetime-local" className={field} value={f.clockOut} onChange={(x) => setF({ ...f, clockOut: x.target.value })} /></label>
          <input className={field} placeholder={t('att.reason')} value={f.reason} onChange={(x) => setF({ ...f, reason: x.target.value })} />
          <span className="flex gap-2">
            <button disabled={f.reason.trim().length < 5} onClick={() => save()} className={primary}>{t('att.save')}</button>
            <button disabled={f.reason.trim().length < 5} onClick={() => save({ voided: !e.voided })} className={ghost}>{e.voided ? t('att.restore') : t('att.void')}</button>
          </span>
          {err && <p className="sm:col-span-4 text-[rgb(var(--accent))]">{err}</p>}
        </div>
      )}
    </div>
  );
};

const ManualEntry: React.FC<{ staff: EmployeeRow[]; onDone: () => void }> = ({ staff, onDone }) => {
  const { t } = useApp();
  const [f, setF] = useState({ employeeId: '', clockIn: '', clockOut: '', reason: '' });
  const [err, setErr] = useState<string | null>(null);
  return (
    <div className="card-lacquer rounded-xl p-3 space-y-2">
      <p className="text-xs font-bold">{t('att.manual')}</p>
      <div className="grid sm:grid-cols-5 gap-2 items-end">
        <select className={field} value={f.employeeId} onChange={(x) => setF({ ...f, employeeId: x.target.value })}>
          <option value="">{t('att.person')}</option>
          {staff.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
        </select>
        <label className="text-[10px] text-[rgb(var(--muted))]">{t('att.in')}<input type="datetime-local" className={field} value={f.clockIn} onChange={(x) => setF({ ...f, clockIn: x.target.value })} /></label>
        <label className="text-[10px] text-[rgb(var(--muted))]">{t('att.out')}<input type="datetime-local" className={field} value={f.clockOut} onChange={(x) => setF({ ...f, clockOut: x.target.value })} /></label>
        <input className={field} placeholder={t('att.reason')} value={f.reason} onChange={(x) => setF({ ...f, reason: x.target.value })} />
        <button
          disabled={!f.employeeId || !f.clockIn || f.reason.trim().length < 5}
          onClick={async () => {
            const r = await sendJson('/api/admin/attendance', { ...f, clockOut: f.clockOut || null });
            if (!r.ok) return setErr(t(errKey(r.error)));
            setErr(null);
            setF({ employeeId: '', clockIn: '', clockOut: '', reason: '' });
            onDone();
          }}
          className={primary}
        >
          {t('att.addEntry')}
        </button>
      </div>
      {err && <p className="text-xs text-[rgb(var(--accent))]">{err}</p>}
    </div>
  );
};

const Devices: React.FC = () => {
  const { t } = useApp();
  const [kiosks, setKiosks] = useState<{ id: string; name: string; createdAt: string; revokedAt: string | null; thisDevice: boolean }[]>([]);
  const [name, setName] = useState('');
  const load = useCallback(async () => {
    const r = await fetch('/api/admin/attendance/kiosks');
    if (r.ok) setKiosks((await r.json()).kiosks);
  }, []);
  useEffect(() => {
    load();
  }, [load]);
  const here = kiosks.find((k) => k.thisDevice && !k.revokedAt);
  return (
    <div className="space-y-3 max-w-2xl">
      <p className="text-xs text-[rgb(var(--muted))]">{t('att.devicesHint')}</p>
      {here ? (
        <p className="text-sm">{t('att.thisIs', { name: here.name })} <a href="/fichar" className="text-[rgb(var(--primary))] underline">{t('att.openClock')}</a></p>
      ) : (
        <div className="flex gap-2">
          <input className={field} placeholder={t('att.deviceName')} value={name} onChange={(x) => setName(x.target.value)} />
          <button
            disabled={name.trim().length < 2}
            onClick={async () => {
              await sendJson('/api/admin/attendance/kiosks', { name });
              setName('');
              load();
            }}
            className={primary}
          >
            {t('att.register')}
          </button>
        </div>
      )}
      {kiosks.map((k) => (
        <div key={k.id} className={`card-lacquer rounded-xl p-3 text-xs flex items-center justify-between ${k.revokedAt ? 'opacity-50' : ''}`}>
          <span><b>{k.name}</b>{k.thisDevice && ` · ${t('att.thisDevice')}`} · {show(k.createdAt)}{k.revokedAt && ` · ${t('att.revoked')}`}</span>
          {!k.revokedAt && (
            <button
              onClick={async () => {
                await sendJson(`/api/admin/attendance/kiosks/${k.id}/revoke`, {});
                load();
              }}
              className={ghost}
            >
              {t('att.revoke')}
            </button>
          )}
        </div>
      ))}
    </div>
  );
};

const VALUE_KEYS = ['maxWeeklyHours', 'maxDailyHours', 'nightStart', 'nightEnd', 'nightSurchargePct', 'sundayHolidaySurchargePct', 'overtimeDayPct', 'overtimeNightPct'] as const;
interface ParamSet { id: string; validFrom: string; values: Record<string, string | number>; source: string }

const Params: React.FC<{ canEdit: boolean }> = ({ canEdit }) => {
  const { t } = useApp();
  const [sets, setSets] = useState<ParamSet[]>([]);
  const [year, setYear] = useState(Number(todayLocal().slice(0, 4)));
  const [holidays, setHolidays] = useState<{ id: string; date: string; name: string; source: string }[]>([]);
  const [draft, setDraft] = useState<{ validFrom: string; source: string; values: Record<string, string> } | null>(null);
  const [hol, setHol] = useState({ date: '', name: '' });
  const [err, setErr] = useState<string | null>(null);
  const load = useCallback(async () => {
    const [a, b] = await Promise.all([fetch('/api/admin/labor/params'), fetch(`/api/admin/labor/holidays?year=${year}`)]);
    if (a.ok) setSets((await a.json()).sets);
    if (b.ok) setHolidays((await b.json()).holidays);
  }, [year]);
  useEffect(() => {
    load();
  }, [load]);
  const current = [...sets].reverse().find((s) => s.validFrom <= todayLocal());

  const startDraft = () => {
    const base = sets[sets.length - 1]?.values || {};
    setDraft({ validFrom: '', source: '', values: Object.fromEntries(VALUE_KEYS.map((k) => [k, String(base[k] ?? '')])) });
  };
  const saveDraft = async () => {
    if (!draft) return;
    const values = Object.fromEntries(VALUE_KEYS.map((k) => [k, k.startsWith('night') && !k.endsWith('Pct') ? draft.values[k] : Number(draft.values[k])]));
    const r = await sendJson('/api/admin/labor/params', { validFrom: draft.validFrom, source: draft.source, values });
    if (!r.ok) return setErr(t(errKey(r.error)));
    setErr(null);
    setDraft(null);
    load();
  };

  return (
    <div className="space-y-6">
      <section className="space-y-2">
        <h2 className="text-sm font-bold">{t('att.paramsTitle')}</h2>
        <p className="text-[11px] text-[rgb(var(--muted))]">{t('att.paramsHint')}</p>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="text-left text-[rgb(var(--muted))]">
                <th className="p-2">{t('att.validFrom')}</th>
                {VALUE_KEYS.map((k) => <th key={k} className="p-2">{t(`att.p_${k}`)}</th>)}
                <th className="p-2">{t('att.source')}</th>
              </tr>
            </thead>
            <tbody>
              {sets.map((s) => (
                <tr key={s.id} className={`border-t border-white/5 ${s.id === current?.id ? 'text-[rgb(var(--primary))]' : ''}`}>
                  <td className="p-2 font-semibold whitespace-nowrap">{s.validFrom}{s.id === current?.id && ` · ${t('att.inForce')}`}</td>
                  {VALUE_KEYS.map((k) => <td key={k} className="p-2">{s.values[k]}</td>)}
                  <td className="p-2 text-[10px] text-[rgb(var(--muted))] max-w-xs">{s.source}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {canEdit && !draft && <button onClick={startDraft} className={ghost}>{t('att.newParams')}</button>}
        {draft && (
          <div className="card-lacquer rounded-xl p-3 space-y-2">
            <div className="grid sm:grid-cols-5 gap-2">
              <label className="text-[10px] text-[rgb(var(--muted))]">{t('att.validFrom')}<input type="date" className={field} value={draft.validFrom} onChange={(x) => setDraft({ ...draft, validFrom: x.target.value })} /></label>
              {VALUE_KEYS.map((k) => (
                <label key={k} className="text-[10px] text-[rgb(var(--muted))]">{t(`att.p_${k}`)}<input className={field} value={draft.values[k]} onChange={(x) => setDraft({ ...draft, values: { ...draft.values, [k]: x.target.value } })} /></label>
              ))}
            </div>
            <input className={field} placeholder={t('att.sourcePh')} value={draft.source} onChange={(x) => setDraft({ ...draft, source: x.target.value })} />
            {err && <p className="text-xs text-[rgb(var(--accent))]">{err}</p>}
            <div className="flex gap-2">
              <button disabled={!draft.validFrom || draft.source.trim().length < 5} onClick={saveDraft} className={primary}>{t('att.save')}</button>
              <button onClick={() => setDraft(null)} className={ghost}>{t('att.close')}</button>
            </div>
          </div>
        )}
      </section>

      <section className="space-y-2">
        <div className="flex items-center gap-2">
          <h2 className="text-sm font-bold">{t('att.holidaysTitle')}</h2>
          <button onClick={() => setYear(year - 1)} className={ghost}>‹</button>
          <span className="text-sm">{year}</span>
          <button onClick={() => setYear(year + 1)} className={ghost}>›</button>
        </div>
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-1">
          {holidays.map((h) => (
            <div key={h.id} className="flex items-center justify-between rounded-lg bg-white/5 px-2 py-1 text-xs">
              <span>{h.date} · {h.name}{h.source === 'manual' && ` · ${t('att.manualHoliday')}`}</span>
              {canEdit && (
                <button
                  onClick={async () => {
                    await fetch(`/api/admin/labor/holidays/${h.id}`, { method: 'DELETE' });
                    load();
                  }}
                  className="text-[rgb(var(--muted))]"
                  aria-label={t('att.delete')}
                >
                  ×
                </button>
              )}
            </div>
          ))}
        </div>
        {canEdit && (
          <div className="flex flex-wrap gap-2">
            <input type="date" className={`${field} max-w-[160px]`} value={hol.date} onChange={(x) => setHol({ ...hol, date: x.target.value })} />
            <input className={`${field} max-w-xs`} placeholder={t('att.holidayName')} value={hol.name} onChange={(x) => setHol({ ...hol, name: x.target.value })} />
            <button
              disabled={!hol.date || hol.name.trim().length < 3}
              onClick={async () => {
                const r = await sendJson('/api/admin/labor/holidays', hol);
                setErr(r.ok ? null : t(errKey(r.error)));
                setHol({ date: '', name: '' });
                load();
              }}
              className={ghost}
            >
              {t('att.addHoliday')}
            </button>
          </div>
        )}
        <p className="text-[11px] text-[rgb(var(--muted))]">{t('att.holidaysHint')}</p>
      </section>
    </div>
  );
};
