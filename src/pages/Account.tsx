import React, { useEffect, useState } from 'react';
import { Link, useLocation } from 'wouter';
import { LogOut, Award } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { optionsText } from '../lib/modifiers';
import { Price } from '../components/Price';
import { botonPrincipal, botonSecundario, campo, etiqueta, hoja, EncabezadoPagina, Mensaje, Kanji } from '../components/linterna';

export const Account: React.FC = () => {
  const [, setLocation] = useLocation();
  const { t, session, sessionLoaded, logout, locale } = useApp();
  const [data, setData] = useState<any>(null);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    if (!sessionLoaded) return;
    if (!session) {
      setLocation('/account/login?returnTo=/account');
      return;
    }
    if (session.kind !== 'customer') return;
    fetch('/api/account')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        setData(d);
        setName(d?.customer?.name || '');
        setPhone(d?.customer?.phone || '');
      });
  }, [sessionLoaded, session]);

  if (sessionLoaded && session?.kind === 'staff') {
    return (
      <div className="max-w-md mx-auto px-margen py-seccion space-y-5">
        <p>{t('auth.staffSessionOnCustomer')}</p>
        <div className="flex flex-wrap gap-3">
          <button type="button" onClick={logout} className={botonSecundario}>
            {t('auth.signOut')}
          </button>
          <Link href="/admin/dashboard" className={botonSecundario}>
            {t('auth.backToPanel')}
          </Link>
        </div>
      </div>
    );
  }

  if (!data) {
    return (
      <ul className="max-w-2xl mx-auto px-margen py-seccion space-y-3" aria-busy="true">
        {[0, 1, 2].map((i) => (
          <li key={i} className={`h-20 ${hoja}`} />
        ))}
      </ul>
    );
  }

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSaved(false);
    const r = await fetch('/api/account/profile', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name, phone }) });
    setSaving(false);
    if (r.ok) setSaved(true);
  };

  const del = async () => {
    if (!confirmDelete) return setConfirmDelete(true);
    await fetch('/api/account/delete', { method: 'POST' });
    window.location.href = '/';
  };

  const loyalty = data.loyalty;
  const fmtDate = (iso: string) => new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short', timeZone: 'America/Bogota' }).format(new Date(iso));

  return (
    <div className="max-w-2xl mx-auto px-margen pt-bloque lg:pt-seccion pb-seccion space-y-bloque">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <EncabezadoPagina kanji="お客様" titulo={t('account.title')}>
          <p className="break-all">{data.customer?.email}</p>
        </EncabezadoPagina>
        <button type="button" onClick={logout} className={botonSecundario}>
          <LogOut size={18} aria-hidden="true" /> {t('auth.signOut')}
        </button>
      </div>

      {loyalty && (
        <dl className="grid grid-cols-2 gap-3">
          <div className={`${hoja} p-5`}>
            <dt className="text-nota font-bold">{t('account.points')}</dt>
            <dd className="text-seccion font-bold tabular-nums text-acento-texto">{new Intl.NumberFormat(locale).format(loyalty.pointsBalance)}</dd>
          </div>
          <div className={`${hoja} p-5`}>
            <dt className="text-nota font-bold">{t('account.tier')}</dt>
            <dd className="font-titulo font-semibold text-plato flex items-center gap-2">
              <Award size={20} aria-hidden="true" />
              {t(`account.${loyalty.tier}`)}
            </dd>
          </div>
        </dl>
      )}

      <section aria-labelledby="pedidos-titulo" className="space-y-4">
        <h2 id="pedidos-titulo" className="font-titulo font-semibold text-seccion">
          {t('account.orders')}
        </h2>
        {data.orders.length === 0 ? (
          <div className={`${hoja} p-6 text-center space-y-4`}>
            <Kanji>ゆっくり</Kanji>
            <p>{t('account.noOrders')}</p>
            <Link href="/menu" className={botonPrincipal}>
              {t('account.goToMenu')}
            </Link>
          </div>
        ) : (
          <ul className="space-y-3">
            {data.orders.map((o: any) => (
              <li key={o.id} className={`${hoja} p-4 flex items-start justify-between gap-3`}>
                <div className="min-w-0">
                  <p className="font-bold tabular-nums">
                    {o.orderNumber} <span className="text-nota font-medium">· {fmtDate(o.createdAt)}</span>
                  </p>
                  <ul className="text-nota break-words">
                    {o.items.map((i: any, k: number) => (
                      <li key={k}>
                        {i.qty}× {i.name}
                        {!!i.selectedModifiers?.length && ` (${optionsText(i.selectedModifiers, locale)})`}
                      </li>
                    ))}
                  </ul>
                </div>
                <div className="text-right shrink-0">
                  <Price linterna amountMinor={o.totalMinor} className="font-bold text-acento-texto" />
                  <Link href={`/order/${o.id}?t=${o.token}`} className="flex items-center justify-end min-h-toque text-nota font-bold underline underline-offset-4 foco-linterna">
                    {t('account.track')}
                  </Link>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="perfil-titulo" className={`${hoja} p-5 sm:p-6 space-y-4`}>
        <h2 id="perfil-titulo" className="font-titulo font-semibold text-seccion">
          {t('account.profile')}
        </h2>
        <form onSubmit={save} className="grid sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="cuenta-nombre" className={etiqueta}>
              {t('account.name')}
            </label>
            <input id="cuenta-nombre" name="name" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} className={campo} />
          </div>
          <div>
            <label htmlFor="cuenta-telefono" className={etiqueta}>
              {t('account.phone')}
            </label>
            <input id="cuenta-telefono" name="tel" type="tel" autoComplete="tel" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} className={campo} />
          </div>
          <div className="sm:col-span-2 flex flex-wrap items-center gap-3 justify-between">
            <div className="flex flex-wrap items-center gap-3">
              <button type="submit" disabled={saving} className={botonSecundario}>
                {saving ? '…' : t('auth.save')}
              </button>
              <div aria-live="polite">{saved && <Mensaje tipo="exito">{t('account.saved')}</Mensaje>}</div>
            </div>
            <button type="button" onClick={del} className={
                confirmDelete
                  ? 'inline-flex items-center justify-center min-h-toque px-5 rounded-pildora border-2 border-error text-error font-bold foco-linterna hover:bg-superficie-alta'
                  : botonSecundario
              }>
              {confirmDelete ? t('account.deleteConfirm') : t('account.deleteAccount')}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
};
