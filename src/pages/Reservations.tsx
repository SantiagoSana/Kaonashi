import React, { useState } from 'react';
import { useApp } from '../context/AppContext';
import { MessageCircle, CheckCircle2, ExternalLink } from 'lucide-react';
import { botonPrincipal, botonSecundario, campo, etiqueta, hoja, EncabezadoPagina, Mensaje } from '../components/linterna';

const todayLocal = () => {
  const d = new Date(Date.now() - 5 * 3600000); // America/Bogota
  return d.toISOString().slice(0, 10);
};

/**
 * Reservations, the Kaonashi way: WhatsApp first. The form is the alternative: it saves the
 * request as "held" (the family confirms it) and opens WhatsApp with the message already written.
 * No fixed time slots: the schedule of each day lives only on Google Maps.
 */
export const Reservations: React.FC = () => {
  const { t, locale, activeBranch } = useApp();
  const [date, setDate] = useState(todayLocal());
  const [partySize, setPartySize] = useState(2);
  const [timeSlot, setTimeSlot] = useState('');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [requests, setRequests] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState(false);
  const [waRequest, setWaRequest] = useState<string | null>(null);

  const mapsUrl = activeBranch.mapsUrl || 'https://maps.app.goo.gl/oWPBRTTv9H7WweCMA';
  const waNumber = activeBranch.whatsapp || '573193978815';
  const waUrl = (text: string) => `https://wa.me/${waNumber}?text=${encodeURIComponent(text)}`;
  const waGeneral = waUrl(t('home.whatsappMsg'));
  const fechaLegible = (iso: string) =>
    new Intl.DateTimeFormat(locale === 'ja' ? 'ja-JP' : locale === 'en' ? 'en-US' : 'es-CO', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(`${iso}T00:00:00Z`));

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
      const mensaje = t('reserve.waMessage', { date: fechaLegible(date), time: timeSlot, n: partySize, name }) + (requests ? `\n${requests}` : '');
      const url = waUrl(mensaje);
      setWaRequest(url);
      // Try to open WhatsApp right away; if the browser blocks it, the button below does it.
      window.open(url, '_blank', 'noopener');
    } catch {
      setError(true);
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="max-w-4xl mx-auto px-margen pt-bloque lg:pt-seccion pb-seccion space-y-bloque">
      <EncabezadoPagina kanji="ご予約" titulo={t('reserve.title')}>
        <p>{t('reserve.subtitle')}</p>
      </EncabezadoPagina>

      {/* WhatsApp first: the one amber fill of the screen */}
      <section aria-labelledby="wa-titulo" className={`${hoja} shadow-hoja p-6 sm:p-8 space-y-4`}>
        <h2 id="wa-titulo" className="font-titulo font-semibold text-seccion text-balance">
          {t('reserve.waTitle')}
        </h2>
        <p className="max-w-[55ch]">{t('reserve.waBody')}</p>
        <a href={waGeneral} target="_blank" rel="noopener noreferrer" className={`${botonPrincipal} w-full sm:w-auto`}>
          <MessageCircle size={20} aria-hidden="true" /> {t('reserve.waCta')}
        </a>
        <p className="text-nota font-bold tabular-nums">{activeBranch.phone || '319 397 8815'}</p>
      </section>

      {waRequest ? (
        <section role="status" aria-labelledby="hecho-titulo" className={`${hoja} p-6 sm:p-8 text-center space-y-4 max-w-xl mx-auto`}>
          <CheckCircle2 size={44} className="mx-auto text-exito" aria-hidden="true" />
          <h2 id="hecho-titulo" className="font-titulo font-semibold text-seccion text-balance">
            {t('reserve.done')}
          </h2>
          <p className="font-bold">
            {fechaLegible(date)} · {timeSlot} · {t('menu.serves', { n: partySize })}
          </p>
          <p>{t('reserve.doneBody')}</p>
          <div className="flex flex-col sm:flex-row gap-3 justify-center pt-2">
            <a href={waRequest} target="_blank" rel="noopener noreferrer" className={botonSecundario}>
              <MessageCircle size={18} aria-hidden="true" /> {t('reserve.openWa')}
            </a>
            <button type="button" onClick={() => setWaRequest(null)} className={botonSecundario}>
              {t('reserve.another')}
            </button>
          </div>
        </section>
      ) : (
        <section aria-labelledby="form-titulo" className="space-y-4">
          <div className="space-y-2">
            <h2 id="form-titulo" className="font-titulo font-semibold text-seccion">
              {t('reserve.formTitle')}
            </h2>
            <p className="max-w-[60ch]">{t('reserve.formBody')}</p>
          </div>

          <form onSubmit={handleBook} className={`${hoja} p-5 sm:p-6 grid gap-5 md:grid-cols-2`}>
            <div>
              <label htmlFor="res-fecha" className={etiqueta}>
                {t('reserve.date')}
              </label>
              <input id="res-fecha" name="fecha" type="date" required min={todayLocal()} value={date} onChange={(e) => setDate(e.target.value)} className={campo} />
            </div>
            <div>
              <label htmlFor="res-personas" className={etiqueta}>
                {t('reserve.party')}
              </label>
              <select id="res-personas" name="personas" value={partySize} onChange={(e) => setPartySize(Number(e.target.value))} className={campo}>
                {Array.from({ length: 12 }, (_, i) => i + 1).map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
            </div>
            <div className="md:col-span-2">
              <label htmlFor="res-hora" className={etiqueta}>
                {t('reserve.timeApprox')}
              </label>
              <input
                id="res-hora"
                name="hora"
                type="text"
                required
                maxLength={40}
                autoComplete="off"
                value={timeSlot}
                onChange={(e) => setTimeSlot(e.target.value)}
                placeholder={t('reserve.timePlaceholder')}
                aria-describedby="res-hora-nota"
                className={campo}
              />
              <a
                id="res-hora-nota"
                href={mapsUrl}
                target="_blank"
                rel="noopener"
                className="mt-2 inline-flex items-center gap-1.5 min-h-toque text-nota font-bold underline underline-offset-4 foco-linterna"
              >
                {t('reserve.hoursNote')} <ExternalLink size={16} aria-hidden="true" />
              </a>
            </div>
            <div className="md:col-span-2">
              <label htmlFor="res-pedidos" className={etiqueta}>
                {t('reserve.requests')}
              </label>
              <textarea
                id="res-pedidos"
                name="pedidos"
                value={requests}
                onChange={(e) => setRequests(e.target.value)}
                maxLength={300}
                rows={3}
                placeholder={t('reserve.celebration')}
                className={`${campo} min-h-28`}
              />
            </div>
            <div>
              <label htmlFor="res-nombre" className={etiqueta}>
                {t('reserve.name')}
              </label>
              <input id="res-nombre" name="name" type="text" required autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} className={campo} />
            </div>
            <div>
              <label htmlFor="res-telefono" className={etiqueta}>
                {t('reserve.phone')}
              </label>
              <input id="res-telefono" name="tel" type="tel" inputMode="tel" required autoComplete="tel" value={phone} onChange={(e) => setPhone(e.target.value)} className={campo} />
            </div>
            <div className="md:col-span-2">
              <label htmlFor="res-correo" className={etiqueta}>
                {t('reserve.email')}
              </label>
              <input id="res-correo" name="email" type="email" required autoComplete="email" spellCheck={false} value={email} onChange={(e) => setEmail(e.target.value)} className={campo} />
            </div>

            <div className="md:col-span-2 space-y-3">
              <p className="text-nota">{t('reserve.noDeposit')}</p>
              {error && <Mensaje tipo="error">{t('reserve.error')}</Mensaje>}
              {/* Secondary on purpose: WhatsApp above is the main way. */}
              <button type="submit" disabled={sending} className={`${botonSecundario} w-full sm:w-auto`}>
                <MessageCircle size={18} aria-hidden="true" /> {sending ? t('reserve.sending') : t('reserve.confirm')}
              </button>
            </div>
          </form>
        </section>
      )}
    </div>
  );
};
