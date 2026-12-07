import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useApp } from '../../context/AppContext';
import { field } from './Pos';
import { sendJson, type EmployeeRow } from './Staff';
import { AlertTriangle, CalendarClock, ChevronLeft, ChevronRight, Copy, X } from 'lucide-react';

interface ShiftRow { id: string; employeeId: string; date: string; start: string; end: string; minutes: number; status: string; note?: string }
interface Warning { employeeId: string; kind: 'weekly_over' | 'daily_over' | 'overlap'; date: string; minutes: number; limitMinutes?: number; shiftId?: string }
interface Swap { id: string; shiftId: string; fromEmployeeId: string; toEmployeeId: string; reason?: string; createdAt: string }
interface Week { shifts: ShiftRow[]; warnings: Warning[]; swaps: Swap[]; employees: EmployeeRow[]; holidays: string[]; params: { maxWeeklyHours: number; maxDailyHours: number } | null }

const SHIFT_ERRORS = ['SHIFT_OVERLAP', 'SHIFT_PAST', 'SHIFT_NOT_FOUND', 'SHIFT_CHANGED', 'SWAP_PENDING', 'SWAP_OVERLAP', 'SWAP_DECIDED', 'INVALID_SHIFT', 'INVALID_WEEK', 'EMPLOYEE_NOT_FOUND'];
const ghost = 'px-3 py-1.5 rounded-xl border border-white/15 text-xs font-semibold disabled:opacity-40';
const addDays = (iso: string, n: number) => new Date(Date.parse(`${iso}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const mondayOf = (iso: string) => {
  const d = new Date(`${iso}T12:00:00Z`).getUTCDay();
  return addDays(iso, -((d + 6) % 7));
};
const todayLocal = () => new Date(Date.now() - 5 * 3600_000).toISOString().slice(0, 10);
const hours = (m: number) => (Math.round((m / 60) * 10) / 10).toLocaleString('es-CO');

/** The weekly schedule: one row per person, one column per day; warnings when a day or week goes past the limit in force. */
export const Shifts: React.FC = () => {
  const { t, can } = useApp();
  const [monday, setMonday] = useState(mondayOf(todayLocal()));
  const [week, setWeek] = useState<Week | null>(null);
  const [adding, setAdding] = useState<{ employeeId: string; date: string } | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const canManage = can('shifts:manage');
  const days = useMemo(() => Array.from({ length: 7 }, (_, i) => addDays(monday, i)), [monday]);

  const load = useCallback(async () => {
    const r = await fetch(`/api/admin/shifts?from=${monday}&to=${addDays(monday, 6)}`);
    if (r.ok) setWeek(await r.json());
  }, [monday]);
  useEffect(() => {
    load();
  }, [load]);

  const nameOf = (id: string) => week?.employees.find((e) => e.id === id)?.name || '—';
  const shiftOf = (id: string) => week?.shifts.find((s) => s.id === id);
  const errText = (e?: string) => t(`shifts.err_${e && SHIFT_ERRORS.includes(e) ? e : 'generic'}`);

  const cancel = async (s: ShiftRow) => {
    const r = await sendJson(`/api/admin/shifts/${s.id}`, { status: 'cancelled' }, 'PATCH');
    setMsg(r.ok ? null : errText(r.error));
    load();
  };
  const copyWeek = async () => {
    const r = await sendJson('/api/admin/shifts/copy-week', { fromMonday: addDays(monday, -7), toMonday: monday });
    setMsg(r.ok ? t('shifts.copied', { n: r.data.created, s: r.data.skipped }) : errText(r.error));
    load();
  };
  const decide = async (sw: Swap, approve: boolean) => {
    const r = await sendJson(`/api/admin/shift-swaps/${sw.id}/decide`, { approve });
    setMsg(r.ok ? (approve ? t('shifts.swapApproved') : t('shifts.swapRejected')) : errText(r.error));
    load();
  };

  const warnText = (w: Warning) =>
    w.kind === 'overlap'
      ? t('shifts.w_overlap', { name: nameOf(w.employeeId), d: w.date })
      : w.kind === 'daily_over'
        ? t('shifts.w_daily', { name: nameOf(w.employeeId), d: w.date, h: hours(w.minutes), max: hours(w.limitMinutes || 0) })
        : t('shifts.w_weekly', { name: nameOf(w.employeeId), h: hours(w.minutes), max: hours(w.limitMinutes || 0) });

  const active = (week?.shifts || []).filter((s) => s.status === 'scheduled');
  const weekly = (id: string) => active.filter((s) => s.employeeId === id).reduce((a, s) => a + s.minutes, 0);

  return (
    <div className="p-6 space-y-5 max-w-7xl">
      <header className="space-y-1">
        <h1 className="font-display text-2xl font-bold flex items-center gap-2">
          <CalendarClock size={20} className="text-[rgb(var(--primary))]" /> {t('shifts.title')}
        </h1>
        <p className="text-xs text-[rgb(var(--muted))]">
          {t('shifts.subtitle')}
          {week?.params && ` ${t('shifts.limits', { w: week.params.maxWeeklyHours, d: week.params.maxDailyHours })}`}
        </p>
      </header>

      <div className="flex flex-wrap items-center gap-2">
        <button aria-label={t('shifts.prev')} onClick={() => setMonday(addDays(monday, -7))} className={ghost}><ChevronLeft size={14} /></button>
        <span className="text-sm font-semibold">{t('shifts.weekOf', { d: monday })}</span>
        <button aria-label={t('shifts.next')} onClick={() => setMonday(addDays(monday, 7))} className={ghost}><ChevronRight size={14} /></button>
        <button onClick={() => setMonday(mondayOf(todayLocal()))} className={ghost}>{t('shifts.thisWeek')}</button>
        {canManage && <button onClick={copyWeek} className={ghost}><Copy size={12} className="inline mr-1" />{t('shifts.copyPrev')}</button>}
      </div>

      {msg && <p className="text-xs">{msg}</p>}

      {week && week.warnings.length > 0 && (
        <div className="rounded-2xl border border-amber-500/30 bg-amber-950/20 p-3 text-xs space-y-1">
          <p className="font-bold flex items-center gap-1.5 text-amber-300"><AlertTriangle size={14} /> {t('shifts.warnings')}</p>
          {week.warnings.map((w, i) => <p key={i}>{warnText(w)}</p>)}
        </div>
      )}

      {week && week.employees.length === 0 && <p className="text-sm text-[rgb(var(--muted))]">{t('shifts.noStaff')}</p>}

      {week && week.employees.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full text-xs border-separate border-spacing-1">
            <thead>
              <tr>
                <th className="text-left p-1">{t('shifts.person')}</th>
                {days.map((d) => (
                  <th key={d} className={`p-1 font-semibold ${week.holidays.includes(d) || new Date(`${d}T12:00:00Z`).getUTCDay() === 0 ? 'text-[rgb(var(--accent))]' : ''}`}>
                    {new Date(`${d}T12:00:00Z`).toLocaleDateString('es-CO', { weekday: 'short', day: 'numeric', timeZone: 'UTC' })}
                    {week.holidays.includes(d) && <span className="block text-[9px] font-normal">{t('shifts.holiday')}</span>}
                  </th>
                ))}
                <th className="p-1">{t('shifts.total')}</th>
              </tr>
            </thead>
            <tbody>
              {week.employees.map((e) => (
                <tr key={e.id}>
                  <td className="p-1 font-semibold whitespace-nowrap">{e.name}</td>
                  {days.map((d) => (
                    <td key={d} className="align-top rounded-lg bg-white/5 p-1 min-w-[96px]">
                      {active.filter((s) => s.employeeId === e.id && s.date === d).map((s) => (
                        <div key={s.id} className={`flex items-center justify-between gap-1 rounded-md px-1.5 py-1 mb-1 ${week.warnings.some((w) => w.shiftId === s.id) ? 'bg-amber-900/40' : 'bg-[rgb(var(--primary))]/15'}`}>
                          <span>{s.start}–{s.end}</span>
                          {canManage && <button aria-label={t('shifts.cancel')} onClick={() => cancel(s)}><X size={11} /></button>}
                        </div>
                      ))}
                      {canManage && (adding?.employeeId === e.id && adding.date === d ? (
                        <AddShift employeeId={e.id} date={d} onDone={(err) => { setAdding(null); setMsg(err ? errText(err) : null); load(); }} />
                      ) : (
                        <button onClick={() => setAdding({ employeeId: e.id, date: d })} className="w-full text-[rgb(var(--muted))] hover:text-[rgb(var(--primary))]">+</button>
                      ))}
                    </td>
                  ))}
                  <td className="p-1 text-center">{hours(weekly(e.id))} h</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {week && (
        <section className="space-y-2">
          <h2 className="text-sm font-bold">{t('shifts.swaps')}</h2>
          {week.swaps.length === 0 && <p className="text-xs text-[rgb(var(--muted))]">{t('shifts.noSwaps')}</p>}
          {week.swaps.map((sw) => {
            const s = shiftOf(sw.shiftId);
            return (
              <div key={sw.id} className="card-lacquer rounded-xl p-3 text-xs flex flex-wrap items-center justify-between gap-2">
                <span>
                  {t('shifts.swapLine', { from: nameOf(sw.fromEmployeeId), to: nameOf(sw.toEmployeeId) })}
                  {s && ` · ${s.date} ${s.start}–${s.end}`}
                  {sw.reason && ` · “${sw.reason}”`}
                </span>
                {canManage && (
                  <span className="flex gap-2">
                    <button onClick={() => decide(sw, true)} className={ghost}>{t('shifts.approve')}</button>
                    <button onClick={() => decide(sw, false)} className={ghost}>{t('shifts.reject')}</button>
                  </span>
                )}
              </div>
            );
          })}
          {canManage && active.length > 0 && <NewSwap shifts={active.filter((s) => s.date >= todayLocal())} employees={week.employees} onDone={(err) => { setMsg(err ? errText(err) : t('shifts.swapCreated')); load(); }} />}
          <p className="text-[11px] text-[rgb(var(--muted))]">{t('shifts.swapHint')}</p>
        </section>
      )}
    </div>
  );
};

const AddShift: React.FC<{ employeeId: string; date: string; onDone: (error?: string) => void }> = ({ employeeId, date, onDone }) => {
  const { t } = useApp();
  const [start, setStart] = useState('17:00');
  const [end, setEnd] = useState('21:00');
  return (
    <div className="space-y-1">
      <input type="time" className={field} value={start} onChange={(x) => setStart(x.target.value)} aria-label={t('shifts.start')} />
      <input type="time" className={field} value={end} onChange={(x) => setEnd(x.target.value)} aria-label={t('shifts.end')} />
      <div className="flex gap-1">
        <button
          onClick={async () => {
            const r = await sendJson('/api/admin/shifts', { employeeId, date, start, end });
            onDone(r.ok ? undefined : r.error || 'generic');
          }}
          className="flex-1 rounded-md bg-[rgb(var(--primary))] text-[rgb(var(--on-primary))] py-1 font-bold"
        >
          {t('shifts.add')}
        </button>
        <button onClick={() => onDone()} className="px-2" aria-label={t('shifts.cancel')}><X size={11} /></button>
      </div>
    </div>
  );
};

const NewSwap: React.FC<{ shifts: ShiftRow[]; employees: EmployeeRow[]; onDone: (error?: string) => void }> = ({ shifts, employees, onDone }) => {
  const { t } = useApp();
  const [shiftId, setShiftId] = useState('');
  const [to, setTo] = useState('');
  const [reason, setReason] = useState('');
  const s = shifts.find((x) => x.id === shiftId);
  const name = (id: string) => employees.find((e) => e.id === id)?.name || '—';
  return (
    <div className="grid sm:grid-cols-4 gap-2 items-center">
      <select className={field} value={shiftId} onChange={(x) => setShiftId(x.target.value)}>
        <option value="">{t('shifts.pickShift')}</option>
        {shifts.map((x) => <option key={x.id} value={x.id}>{name(x.employeeId)} · {x.date} {x.start}–{x.end}</option>)}
      </select>
      <select className={field} value={to} onChange={(x) => setTo(x.target.value)}>
        <option value="">{t('shifts.pickMate')}</option>
        {employees.filter((e) => e.id !== s?.employeeId).map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
      </select>
      <input className={field} placeholder={t('shifts.reason')} value={reason} onChange={(x) => setReason(x.target.value)} />
      <button
        disabled={!shiftId || !to}
        onClick={async () => {
          const r = await sendJson('/api/admin/shift-swaps', { shiftId, toEmployeeId: to, reason: reason || undefined });
          setShiftId('');
          setTo('');
          setReason('');
          onDone(r.ok ? undefined : r.error || 'generic');
        }}
        className={ghost}
      >
        {t('shifts.requestSwap')}
      </button>
    </div>
  );
};
