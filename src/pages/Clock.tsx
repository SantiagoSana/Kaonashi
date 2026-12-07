import React, { useCallback, useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { useApp } from '../context/AppContext';

interface Person {
  id: string;
  label: string;
  working: boolean;
}
interface MyShift {
  id: string;
  date: string;
  start: string;
  end: string;
}

async function post(url: string, body: unknown) {
  const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const d = await r.json().catch(() => ({}));
  return { ok: r.ok, status: r.status, data: d };
}

const timeOf = (iso: string) => new Date(iso).toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Bogota' });

const PinPad: React.FC<{ title: string; onSubmit: (pin: string) => void; onCancel: () => void; busy?: boolean }> = ({ title, onSubmit, onCancel, busy }) => {
  const { t } = useApp();
  const [pin, setPin] = useState('');
  const press = (d: string) => setPin((p) => (p.length < 6 ? p + d : p));
  return (
    <div className="space-y-4 text-center">
      <p className="font-display text-xl">{title}</p>
      <p className="font-mono text-3xl tracking-[0.5em] h-10" aria-live="polite">{'•'.repeat(pin.length) || ' '}</p>
      <div className="grid grid-cols-3 gap-3 max-w-xs mx-auto">
        {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => (
          <button key={d} onClick={() => press(d)} className="h-16 rounded-2xl bg-white/5 border border-white/10 text-2xl font-bold">{d}</button>
        ))}
        <button onClick={() => setPin((p) => p.slice(0, -1))} className="h-16 rounded-2xl text-sm text-[rgb(var(--muted))]">{t('clock.delete')}</button>
        <button onClick={() => press('0')} className="h-16 rounded-2xl bg-white/5 border border-white/10 text-2xl font-bold">0</button>
        <button disabled={pin.length < 4 || busy} onClick={() => onSubmit(pin)} className="h-16 rounded-2xl bg-[rgb(var(--primary))] text-[rgb(var(--on-primary))] font-bold disabled:opacity-40">{t('clock.ok')}</button>
      </div>
      <button onClick={onCancel} className="text-xs text-[rgb(var(--muted))] underline">{t('clock.back')}</button>
    </div>
  );
};

const People: React.FC<{ people: Person[]; onPick: (p: Person) => void; exclude?: string }> = ({ people, onPick, exclude }) => {
  const { t } = useApp();
  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
      {people.filter((p) => p.id !== exclude).map((p) => (
        <button key={p.id} onClick={() => onPick(p)} className="rounded-2xl border border-white/10 bg-white/5 p-4 text-left">
          <span className="block font-semibold">{p.label}</span>
          <span className={`text-[11px] ${p.working ? 'text-[rgb(var(--jade))]' : 'text-[rgb(var(--muted))]'}`}>{p.working ? t('clock.working') : t('clock.notWorking')}</span>
        </button>
      ))}
    </div>
  );
};

const errorText = (t: (k: string, v?: any) => string, d: any) =>
  d?.error === 'RATE_LIMITED' ? t('clock.locked', { m: Math.ceil((d.retryAfterSeconds || 60) / 60) }) : d?.error === 'QR_EXPIRED' ? t('clock.qrExpired') : d?.error === 'INVALID_PIN' ? t('clock.badPin') : t('clock.error');

const Result: React.FC<{ r: { action: 'in' | 'out'; at: string; name: string } }> = ({ r }) => {
  const { t } = useApp();
  return (
    <div className="text-center space-y-2 py-10">
      <p className="font-display text-3xl">{r.action === 'in' ? t('clock.welcome', { name: r.name }) : t('clock.bye', { name: r.name })}</p>
      <p className="text-[rgb(var(--muted))]">{r.action === 'in' ? t('clock.inAt', { time: timeOf(r.at) }) : t('clock.outAt', { time: timeOf(r.at) })}</p>
    </div>
  );
};

/** The clock on the restaurant's tablet: tap your name, type your PIN. Or scan its QR with your phone. */
export const ClockKiosk: React.FC = () => {
  const { t } = useApp();
  const [state, setState] = useState<{ kiosk: { name: string }; employees: Person[]; qr: { path: string; expiresInMs: number } } | null>(null);
  const [unregistered, setUnregistered] = useState(false);
  const [qrImg, setQrImg] = useState<string | null>(null);
  const [now, setNow] = useState(new Date());
  const [who, setWho] = useState<Person | null>(null);
  const [mode, setMode] = useState<'punch' | 'shifts'>('punch');
  const [result, setResult] = useState<{ action: 'in' | 'out'; at: string; name: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const r = await fetch('/api/kiosk/state');
    if (r.status === 401) return setUnregistered(true);
    if (!r.ok) return;
    const d = await r.json();
    setState(d);
    QRCode.toDataURL(new URL(d.qr.path, window.location.origin).toString(), { margin: 1, width: 200 }).then(setQrImg).catch(() => setQrImg(null));
  }, []);
  useEffect(() => {
    load();
    const i = setInterval(load, 20_000);
    const c = setInterval(() => setNow(new Date()), 1000);
    return () => {
      clearInterval(i);
      clearInterval(c);
    };
  }, [load]);
  useEffect(() => {
    if (!result && !error) return;
    const x = setTimeout(() => {
      setResult(null);
      setError(null);
    }, 5000);
    return () => clearTimeout(x);
  }, [result, error]);

  if (unregistered) {
    return (
      <div className="min-h-screen flex items-center justify-center p-8 text-center">
        <div className="max-w-md space-y-3">
          <p className="font-display text-2xl">{t('clock.unregistered')}</p>
          <p className="text-sm text-[rgb(var(--muted))]">{t('clock.unregisteredHint')}</p>
        </div>
      </div>
    );
  }

  const punch = async (pin: string) => {
    if (!who) return;
    setBusy(true);
    const r = await post('/api/kiosk/punch', { employeeId: who.id, pin });
    setBusy(false);
    setWho(null);
    if (!r.ok) return setError(errorText(t, r.data));
    setResult(r.data);
    load();
  };

  return (
    <div className="min-h-screen p-6 md:p-10 grid md:grid-cols-[1fr_260px] gap-8">
      <main className="space-y-6">
        <header className="flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <p className="font-display text-3xl">{now.toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Bogota' })}</p>
            <p className="text-sm text-[rgb(var(--muted))]">{now.toLocaleDateString('es-CO', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'America/Bogota' })} · {state?.kiosk.name}</p>
          </div>
          <div className="flex gap-2">
            <button onClick={() => { setMode('punch'); setWho(null); }} className={`px-3 py-1.5 rounded-full text-xs border ${mode === 'punch' ? 'border-[rgb(var(--primary))] text-[rgb(var(--primary))]' : 'border-white/10'}`}>{t('clock.punchTab')}</button>
            <button onClick={() => { setMode('shifts'); setWho(null); }} className={`px-3 py-1.5 rounded-full text-xs border ${mode === 'shifts' ? 'border-[rgb(var(--primary))] text-[rgb(var(--primary))]' : 'border-white/10'}`}>{t('clock.shiftsTab')}</button>
          </div>
        </header>
        {result && <Result r={result} />}
        {error && <p className="text-center text-[rgb(var(--accent))] py-6">{error}</p>}
        {!result && !error && mode === 'punch' && (who ? (
          <PinPad title={t('clock.pinFor', { name: who.label })} busy={busy} onSubmit={punch} onCancel={() => setWho(null)} />
        ) : (
          <>
            <p className="text-sm text-[rgb(var(--muted))]">{t('clock.pickName')}</p>
            <People people={state?.employees || []} onPick={setWho} />
          </>
        ))}
        {!result && !error && mode === 'shifts' && <ShiftsAtClock people={state?.employees || []} onDone={() => setMode('punch')} />}
      </main>
      <aside className="space-y-3 text-center">
        {qrImg && <img src={qrImg} alt={t('clock.qrAlt')} className="mx-auto rounded-xl bg-white p-2" width={200} height={200} />}
        <p className="text-xs text-[rgb(var(--muted))]">{t('clock.qrHint')}</p>
      </aside>
    </div>
  );
};

/** "My shifts" at the clock, and asking a colleague to take one: both type their PIN, a manager approves. */
const ShiftsAtClock: React.FC<{ people: Person[]; onDone: () => void }> = ({ people, onDone }) => {
  const { t } = useApp();
  const [me, setMe] = useState<Person | null>(null);
  const [myPin, setMyPin] = useState('');
  const [shifts, setShifts] = useState<MyShift[] | null>(null);
  const [shift, setShift] = useState<MyShift | null>(null);
  const [mate, setMate] = useState<Person | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const reset = () => {
    setMe(null);
    setMyPin('');
    setShifts(null);
    setShift(null);
    setMate(null);
  };
  if (msg) return <div className="text-center py-10 space-y-3"><p>{msg}</p><button onClick={() => { setMsg(null); reset(); onDone(); }} className="text-xs underline">{t('clock.back')}</button></div>;
  if (!me) return <><p className="text-sm text-[rgb(var(--muted))]">{t('clock.pickName')}</p><People people={people} onPick={setMe} /></>;
  if (!shifts) {
    return (
      <PinPad
        title={t('clock.pinFor', { name: me.label })}
        onCancel={reset}
        onSubmit={async (pin) => {
          const r = await post('/api/kiosk/my-shifts', { employeeId: me.id, pin });
          if (!r.ok) return setMsg(errorText(t, r.data));
          setMyPin(pin);
          setShifts(r.data.shifts);
        }}
      />
    );
  }
  if (!shift) {
    return (
      <div className="space-y-3">
        <p className="text-sm">{shifts.length ? t('clock.myShifts') : t('clock.noShifts')}</p>
        {shifts.map((s) => (
          <div key={s.id} className="flex justify-between items-center rounded-xl border border-white/10 p-3 text-sm">
            <span>{new Date(`${s.date}T12:00:00Z`).toLocaleDateString('es-CO', { weekday: 'long', day: 'numeric', month: 'short' })} · {s.start}–{s.end}</span>
            <button onClick={() => setShift(s)} className="text-xs text-[rgb(var(--primary))] underline">{t('clock.askSwap')}</button>
          </div>
        ))}
        <button onClick={reset} className="text-xs text-[rgb(var(--muted))] underline">{t('clock.back')}</button>
      </div>
    );
  }
  if (!mate) return <><p className="text-sm text-[rgb(var(--muted))]">{t('clock.pickMate')}</p><People people={people} exclude={me.id} onPick={setMate} /></>;
  return (
    <PinPad
      title={t('clock.mateAgrees', { name: mate.label })}
      onCancel={() => setMate(null)}
      onSubmit={async (pin) => {
        const r = await post('/api/kiosk/swap', { shiftId: shift.id, fromEmployeeId: me.id, fromPin: myPin, toEmployeeId: mate.id, toPin: pin });
        setMsg(r.ok ? t('clock.swapSent') : r.data?.error === 'SWAP_PENDING' ? t('clock.swapPending') : errorText(t, r.data));
      }}
    />
  );
};

/** The phone flow, opened from the QR on the restaurant's screen. */
export const ClockPhone: React.FC = () => {
  const { t } = useApp();
  const params = new URLSearchParams(window.location.search);
  const k = params.get('k') || '';
  const c = params.get('c') || '';
  const [people, setPeople] = useState<Person[] | null>(null);
  const [who, setWho] = useState<Person | null>(null);
  const [result, setResult] = useState<{ action: 'in' | 'out'; at: string; name: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    fetch(`/api/attendance/qr?k=${encodeURIComponent(k)}&c=${encodeURIComponent(c)}`)
      .then(async (r) => (r.ok ? setPeople((await r.json()).employees) : setError(t('clock.qrExpired'))))
      .catch(() => setError(t('clock.error')));
  }, [k, c]);
  return (
    <div className="min-h-screen p-6 max-w-md mx-auto space-y-6">
      <p className="font-display text-2xl">{t('clock.phoneTitle')}</p>
      {error && <p className="text-[rgb(var(--accent))]">{error}</p>}
      {result && <Result r={result} />}
      {!error && !result && people && (who ? (
        <PinPad
          title={t('clock.pinFor', { name: who.label })}
          onCancel={() => setWho(null)}
          onSubmit={async (pin) => {
            const r = await post('/api/attendance/qr-punch', { k, c, employeeId: who.id, pin });
            if (!r.ok) return setError(errorText(t, r.data));
            setResult(r.data);
          }}
        />
      ) : (
        <People people={people} onPick={setWho} />
      ))}
    </div>
  );
};
