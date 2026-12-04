import React, { useState } from 'react';
import { useApp } from '../context/AppContext';
import { Calendar, Users, Clock, CheckCircle2, MessageCircle, MapPin } from 'lucide-react';

// Times the kitchen can seat a table. The schedule of the day itself lives on Google Maps.
const SLOTS = ['13:00', '13:30', '14:00', '14:30', '15:00', '16:00', '17:00', '17:30', '18:00', '18:30', '19:00', '19:30', '20:00'];

const todayLocal = () => {
  const d = new Date(Date.now() - 5 * 3600000); // America/Bogota
  return d.toISOString().slice(0, 10);
};

export const Reservations: React.FC = () => {
  const { t, activeBranch } = useApp();
  const [date, setDate] = useState(todayLocal());
  const [partySize, setPartySize] = useState(2);
  const [timeSlot, setTimeSlot] = useState('19:00');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [requests, setRequests] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState(false);
  const [booked, setBooked] = useState<{ status: string } | null>(null);

  const mapsUrl = activeBranch.mapsUrl || 'https://maps.app.goo.gl/oWPBRTTv9H7WweCMA';
  const wa = `https://wa.me/${activeBranch.whatsapp || '573193978815'}?text=${encodeURIComponent(
    `${t('home.whatsappMsg')} ${date} · ${timeSlot} · ${partySize}`
  )}`;

  const handleBook = async (e: React.FormEvent) => {
    e.preventDefault();
    setSending(true);
    setError(false);
    try {
      const res = await fetch('/api/reservations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ date, timeSlot, partySize, guestInfo: { name, email, phone, specialRequests: requests || undefined } }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      setBooked({ status: data.reservation?.status });
    } catch {
      setError(true);
    } finally {
      setSending(false);
    }
  };

  const field = 'w-full bg-[rgb(var(--background))] border border-[rgb(var(--primary))]/15 rounded-xl px-3 py-2.5 text-sm focus:border-[rgb(var(--primary))] focus:outline-none';

  return (
    <div className="max-w-4xl mx-auto px-4 py-10 pb-24 space-y-8">
      <header className="space-y-2">
        <p className="text-xs tracking-[0.3em] uppercase text-[rgb(var(--primary))] font-display">ご予約</p>
        <h1 className="font-display text-3xl font-bold">{t('reserve.title')}</h1>
        <p className="text-sm text-[rgb(var(--muted))] max-w-xl">{t('reserve.subtitle')}</p>
      </header>

      {booked ? (
        <div className="card-lacquer rounded-2xl p-8 text-center space-y-4 max-w-md mx-auto">
          <CheckCircle2 size={48} className="text-[rgb(var(--jade))] mx-auto" />
          <h2 className="font-display text-xl font-bold">{t('reserve.done')}</h2>
          <p className="text-sm text-[rgb(var(--muted))]">
            {date} · {timeSlot} · {partySize} <Users size={12} className="inline" />
          </p>
          <p className="text-sm text-[rgb(var(--muted))]">{t('reserve.doneBody')}</p>
          <div className="flex flex-col sm:flex-row gap-2 justify-center pt-2">
            <a href={wa} target="_blank" rel="noopener noreferrer" className="px-5 py-2.5 bg-[rgb(var(--primary))] text-[rgb(var(--on-primary))] text-xs font-bold rounded-full inline-flex items-center justify-center gap-2">
              <MessageCircle size={14} /> {t('home.whatsapp')}
            </a>
            <button onClick={() => setBooked(null)} className="px-5 py-2.5 border border-white/15 text-xs rounded-full">
              {t('reserve.another')}
            </button>
          </div>
        </div>
      ) : (
        <form onSubmit={handleBook} className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <div className="md:col-span-2 card-lacquer rounded-2xl p-6 space-y-5">
            <div className="grid grid-cols-2 gap-4">
              <label className="space-y-1">
                <span className="text-xs text-[rgb(var(--muted))] flex items-center gap-1"><Calendar size={12} /> {t('reserve.date')}</span>
                <input type="date" required min={todayLocal()} value={date} onChange={(e) => setDate(e.target.value)} className={field} />
              </label>
              <label className="space-y-1">
                <span className="text-xs text-[rgb(var(--muted))] flex items-center gap-1"><Users size={12} /> {t('reserve.party')}</span>
                <select value={partySize} onChange={(e) => setPartySize(Number(e.target.value))} className={field}>
                  {Array.from({ length: 12 }, (_, i) => i + 1).map((n) => (
                    <option key={n} value={n}>{n}</option>
                  ))}
                </select>
              </label>
            </div>

            <div className="space-y-2">
              <span className="text-xs text-[rgb(var(--muted))] flex items-center gap-1"><Clock size={12} /> {t('reserve.time')}</span>
              <div className="grid grid-cols-4 sm:grid-cols-5 gap-2">
                {SLOTS.map((slot) => (
                  <button
                    key={slot}
                    type="button"
                    onClick={() => setTimeSlot(slot)}
                    aria-pressed={timeSlot === slot}
                    className={`py-2 rounded-lg text-xs font-mono border transition-all ${
                      timeSlot === slot
                        ? 'border-[rgb(var(--primary))] bg-[rgb(var(--primary))] text-[rgb(var(--on-primary))] font-bold'
                        : 'border-white/5 bg-[rgb(var(--background))] text-[rgb(var(--muted))] hover:text-[rgb(var(--text))]'
                    }`}
                  >
                    {slot}
                  </button>
                ))}
              </div>
              <a href={mapsUrl} target="_blank" rel="noopener noreferrer" className="text-[11px] text-[rgb(var(--primary))] hover:underline inline-flex items-center gap-1">
                <MapPin size={11} /> {t('reserve.hoursNote')}
              </a>
            </div>

            <label className="block space-y-1">
              <span className="text-xs text-[rgb(var(--muted))]">{t('reserve.requests')}</span>
              <textarea value={requests} onChange={(e) => setRequests(e.target.value)} maxLength={300} rows={3} placeholder={t('reserve.celebration')} className={field} />
            </label>
          </div>

          <div className="card-lacquer rounded-2xl p-6 space-y-3 h-fit">
            <label className="block space-y-1">
              <span className="text-xs text-[rgb(var(--muted))]">{t('reserve.name')}</span>
              <input required value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" className={field} />
            </label>
            <label className="block space-y-1">
              <span className="text-xs text-[rgb(var(--muted))]">{t('reserve.phone')}</span>
              <input type="tel" required value={phone} onChange={(e) => setPhone(e.target.value)} autoComplete="tel" className={field} />
            </label>
            <label className="block space-y-1">
              <span className="text-xs text-[rgb(var(--muted))]">{t('reserve.email')}</span>
              <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" className={field} />
            </label>
            <p className="text-[11px] text-[rgb(var(--muted))] leading-relaxed">{t('reserve.noDeposit')}</p>
            {error && <p className="text-[11px] text-[rgb(var(--accent))]">{t('reserve.error')}</p>}
            <button type="submit" disabled={sending} className="w-full py-3 bg-[rgb(var(--primary))] text-[rgb(var(--on-primary))] font-bold text-sm rounded-full disabled:opacity-50">
              {sending ? '…' : t('reserve.confirm')}
            </button>
          </div>
        </form>
      )}
    </div>
  );
};
