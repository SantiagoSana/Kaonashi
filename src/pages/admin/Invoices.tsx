import React, { useCallback, useEffect, useState } from 'react';
import { useApp } from '../../context/AppContext';
import type { InvoiceDocument, InvoiceStatus } from '../../lib/types';
import { formatCop } from '../../lib/useRestaurantStatus';
import { InvoiceLine, field, chip } from './Pos';
import { FileText, RotateCw } from 'lucide-react';

/** Electronic documents queue: what the provider accepted, what waits, what was rejected and why. */
export const Invoices: React.FC = () => {
  const { t } = useApp();
  const [status, setStatus] = useState<InvoiceStatus | 'all'>('all');
  const [docs, setDocs] = useState<InvoiceDocument[]>([]);
  const [provider, setProvider] = useState<{ name: string; automatic: boolean } | null>(null);

  const load = useCallback(async () => {
    const r = await fetch(`/api/admin/invoices${status === 'all' ? '' : `?status=${status}`}`);
    if (!r.ok) return;
    const d = await r.json();
    setDocs(d.invoices);
    setProvider(d.provider);
  }, [status]);
  useEffect(() => {
    load();
  }, [load]);

  return (
    <div className="p-6 space-y-6 max-w-5xl">
      <header className="space-y-1">
        <h1 className="font-display text-2xl font-bold flex items-center gap-2">
          <FileText size={20} className="text-[rgb(var(--primary))]" /> {t('inv.title')}
        </h1>
        <p className="text-xs text-[rgb(var(--muted))]">{t('inv.subtitle')}</p>
        {provider && <p className="text-[11px] text-[rgb(var(--muted))]">{t(`inv.provider_${provider.name}`)}</p>}
      </header>
      <div className="flex flex-wrap gap-2">
        {(['all', 'pending', 'accepted', 'rejected'] as const).map((s) => (
          <button key={s} onClick={() => setStatus(s)} className={chip(status === s)}>{s === 'all' ? t('inv.all') : t(`pos.inv_${s}`)}</button>
        ))}
      </div>
      {docs.length === 0 && <p className="text-sm text-[rgb(var(--muted))]">{t('inv.empty')}</p>}
      <div className="grid gap-3">
        {docs.map((d) => (
          <DocCard key={d.id} d={d} onChange={load} />
        ))}
      </div>
    </div>
  );
};

const DocCard: React.FC<{ d: InvoiceDocument; onChange: () => void }> = ({ d, onChange }) => {
  const { t } = useApp();
  const [busy, setBusy] = useState(false);
  const [fix, setFix] = useState(false);
  const [buyer, setBuyer] = useState({ docType: d.buyer?.docType || 'CC', docNumber: '', name: d.buyer?.name || '', email: '' });
  const [error, setError] = useState<string | null>(null);
  const post = async (url: string, body: unknown) => {
    setBusy(true);
    setError(null);
    const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    setBusy(false);
    if (!r.ok) setError(t('dlv.err'));
    onChange();
  };
  const superseded = (d as any).supersededBy;
  return (
    <div className={`card-lacquer rounded-2xl p-4 space-y-2 ${superseded ? 'opacity-50' : ''}`}>
      <div className="flex flex-wrap justify-between gap-2 text-xs">
        <span className="font-mono font-bold">{d.orderNumber}</span>
        <span className="text-[rgb(var(--muted))]">{new Date(d.createdAt).toLocaleString('es-CO', { dateStyle: 'short', timeStyle: 'short' })}</span>
      </div>
      <InvoiceLine d={d} onChange={onChange} />
      {d.buyer && <p className="text-[11px] text-[rgb(var(--muted))]">{d.buyer.docType} {d.buyer.docNumber} · {d.buyer.name}</p>}
      <p className="text-[11px] text-[rgb(var(--muted))]">{d.lines.map((l) => `${l.qty} × ${l.description} ${formatCop(l.totalMinor)}`).join(' · ')}</p>
      <p className="text-[10px] text-[rgb(var(--muted))]">{t('inv.attempts', { n: d.attempts })}{superseded ? ` · ${t('inv.superseded')}` : ''}</p>
      {!superseded && (
        <div className="flex flex-wrap gap-2">
          {d.status === 'pending' && d.provider !== 'manual' && (
            <button disabled={busy} onClick={() => post(`/api/admin/invoices/${d.id}/retry`, {})} className="px-3 py-2 rounded-xl border border-white/15 text-xs font-semibold">
              <RotateCw size={12} className="inline mr-1" />{t('inv.retry')}
            </button>
          )}
          {d.status === 'rejected' && (
            <button onClick={() => setFix(!fix)} className="px-3 py-2 rounded-xl border border-white/15 text-xs font-semibold">{t('inv.reissue')}</button>
          )}
        </div>
      )}
      {fix && d.status === 'rejected' && !superseded && (
        <form
          className="grid sm:grid-cols-5 gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            const body = buyer.docNumber ? { buyer: { docType: buyer.docType, docNumber: buyer.docNumber, name: buyer.name, email: buyer.email || undefined } } : { withoutBuyer: !d.buyer };
            post(`/api/admin/invoices/${d.id}/reissue`, body).then(() => setFix(false));
          }}
        >
          <select value={buyer.docType} onChange={(e) => setBuyer({ ...buyer, docType: e.target.value as any })} className={field}>
            {['CC', 'CE', 'NIT', 'PP'].map((x) => <option key={x}>{x}</option>)}
          </select>
          <input value={buyer.docNumber} onChange={(e) => setBuyer({ ...buyer, docNumber: e.target.value })} placeholder={t('pos.docNumber')} autoComplete="off" className={field} />
          <input value={buyer.name} onChange={(e) => setBuyer({ ...buyer, name: e.target.value })} placeholder={t('pos.buyerName')} className={field} />
          <input value={buyer.email} onChange={(e) => setBuyer({ ...buyer, email: e.target.value })} type="email" placeholder={t('pos.buyerEmail')} className={field} />
          <button disabled={busy} className="px-3 py-2 rounded-xl bg-[rgb(var(--primary))] text-[rgb(var(--on-primary))] text-xs font-bold">{t('inv.reissueBtn')}</button>
          <p className="sm:col-span-5 text-[10px] text-[rgb(var(--muted))]">{t('inv.reissueHint')}</p>
        </form>
      )}
      {error && <p className="text-xs text-[rgb(var(--accent))]">{error}</p>}
    </div>
  );
};
