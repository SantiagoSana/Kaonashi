import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useApp } from '../../context/AppContext';
import type { InventoryItem, InventoryMovement } from '../../lib/types';
import type { DishAvailability, DishCost, StockState } from '../../lib/inventory';
import { formatCop } from '../../lib/useRestaurantStatus';
import { field, chip } from './Pos';
import { AlertTriangle, Boxes, Plus, Trash2 } from 'lucide-react';

type Item = InventoryItem & { state: StockState };
type Tab = 'items' | 'purchase' | 'waste' | 'count' | 'recipes' | 'movements';
interface Dish {
  id: string;
  name: string;
  category: string;
  price: number;
  modifiers: { id: string; name: string; group?: string }[];
  lines: { sku: string; qty: number; modifierId: string | null }[];
  cost: DishCost;
  availability: DishAvailability | null;
}

const qtyFmt = (n: number) => (Math.round(n * 1000) / 1000).toLocaleString('es-CO');
const newKey = () => crypto.randomUUID();
const stateClass: Record<StockState, string> = {
  ok: 'text-[rgb(var(--jade))]',
  low: 'text-amber-400',
  out: 'text-[rgb(var(--accent))]',
  untracked: 'text-[rgb(var(--muted))]',
};

async function postJson(url: string, body: unknown, method = 'POST') {
  const r = await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const d = await r.json().catch(() => ({}));
  return { ok: r.ok, error: d.error as string | undefined, data: d };
}

/** Inventory tied to sales: items, purchases, waste, physical counts, recipes and food cost. */
export const Inventory: React.FC = () => {
  const { t, can } = useApp();
  const [tab, setTab] = useState<Tab>('items');
  const [items, setItems] = useState<Item[]>([]);
  const [alerts, setAlerts] = useState<Item[]>([]);
  const [valueMinor, setValueMinor] = useState(0);
  const [loaded, setLoaded] = useState(false);
  const canAdjust = can('inventory:adjust');

  const load = useCallback(async () => {
    const r = await fetch('/api/admin/inventory');
    if (!r.ok) return;
    const d = await r.json();
    setItems(d.items);
    setAlerts(d.alerts);
    setValueMinor(d.valueMinor);
    setLoaded(true);
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  const tabs: Tab[] = canAdjust ? ['items', 'purchase', 'waste', 'count', 'recipes', 'movements'] : ['items', 'recipes', 'movements'];
  const active = items.filter((i) => i.active !== false);

  return (
    <div className="p-6 space-y-6 max-w-6xl">
      <header className="space-y-1">
        <h1 className="font-display text-2xl font-bold flex items-center gap-2">
          <Boxes size={20} className="text-[rgb(var(--primary))]" /> {t('inv2.title')}
        </h1>
        <p className="text-xs text-[rgb(var(--muted))]">{t('inv2.subtitle')}</p>
        {loaded && items.length > 0 && <p className="text-[11px] text-[rgb(var(--muted))]">{t('inv2.value', { v: formatCop(valueMinor) })}</p>}
      </header>

      {alerts.length > 0 && (
        <div className="rounded-2xl border border-amber-500/30 bg-amber-950/20 p-4 text-xs space-y-1">
          <p className="font-bold flex items-center gap-1.5 text-amber-300"><AlertTriangle size={14} /> {t('inv2.alerts', { n: alerts.length })}</p>
          <p className="text-[rgb(var(--muted))]">
            {alerts.map((a) => `${a.name}: ${qtyFmt(a.onHand)} ${a.unit} (${t('inv2.min')} ${qtyFmt(a.parLevel)})`).join(' · ')}
          </p>
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        {tabs.map((x) => (
          <button key={x} onClick={() => setTab(x)} className={chip(tab === x)}>{t(`inv2.tab_${x}`)}</button>
        ))}
      </div>

      {loaded && items.length === 0 && tab === 'items' && <EmptyState canAdjust={canAdjust} onDone={load} />}
      {tab === 'items' && items.length > 0 && <ItemsTab items={items} canAdjust={canAdjust} onChange={load} />}
      {tab === 'items' && canAdjust && <NewItem onDone={load} />}
      {tab === 'purchase' && <PurchaseTab items={active} onDone={load} />}
      {tab === 'waste' && <WasteTab items={active} onDone={load} />}
      {tab === 'count' && <CountTab items={active} onDone={load} />}
      {tab === 'recipes' && <RecipesTab items={active} canAdjust={canAdjust} />}
      {tab === 'movements' && <MovementsTab items={items} />}
    </div>
  );
};

const EmptyState: React.FC<{ canAdjust: boolean; onDone: () => void }> = ({ canAdjust, onDone }) => {
  const { t } = useApp();
  const [busy, setBusy] = useState(false);
  return (
    <div className="card-lacquer rounded-2xl p-5 space-y-3 text-sm">
      <p>{t('inv2.empty')}</p>
      {canAdjust && (
        <>
          <button
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              await postJson('/api/admin/inventory/starter', {});
              setBusy(false);
              onDone();
            }}
            className="px-4 py-2 rounded-xl bg-[rgb(var(--primary))] text-[rgb(var(--on-primary))] text-xs font-bold"
          >
            {t('inv2.starter')}
          </button>
          <p className="text-[11px] text-[rgb(var(--muted))]">{t('inv2.starterHint')}</p>
        </>
      )}
    </div>
  );
};

const ItemsTab: React.FC<{ items: Item[]; canAdjust: boolean; onChange: () => void }> = ({ items, canAdjust, onChange }) => {
  const { t } = useApp();
  const [edit, setEdit] = useState<string | null>(null);
  const [draft, setDraft] = useState({ parLevel: '', supplier: '' });
  const untracked = items.some((i) => i.state === 'untracked' && i.active !== false);
  return (
    <div className="space-y-2">
      {untracked && <p className="text-[11px] text-[rgb(var(--muted))]">{t('inv2.untrackedHint')}</p>}
      <div className="overflow-x-auto card-lacquer rounded-2xl">
        <table className="w-full text-xs">
          <thead className="text-[rgb(var(--muted))] text-left">
            <tr>
              <th className="p-3">{t('inv2.item')}</th>
              <th className="p-3">{t('inv2.state')}</th>
              <th className="p-3 text-right">{t('inv2.onHand')}</th>
              <th className="p-3 text-right">{t('inv2.min')}</th>
              <th className="p-3 text-right">{t('inv2.unitCost')}</th>
              <th className="p-3">{t('inv2.supplier')}</th>
              <th className="p-3" />
            </tr>
          </thead>
          <tbody>
            {items.map((i) => (
              <tr key={i.id} className={`border-t border-white/5 ${i.active === false ? 'opacity-40' : ''}`}>
                <td className="p-3">
                  <span className="font-semibold">{i.name}</span>
                  <span className="block text-[10px] text-[rgb(var(--muted))] font-mono">{i.sku}</span>
                </td>
                <td className={`p-3 font-semibold ${stateClass[i.state]}`}>{t(`inv2.st_${i.state}`)}</td>
                <td className={`p-3 text-right font-mono ${i.onHand < 0 ? 'text-[rgb(var(--accent))]' : ''}`}>{qtyFmt(i.onHand)} {i.unit}</td>
                <td className="p-3 text-right font-mono">
                  {edit === i.id ? <input value={draft.parLevel} onChange={(e) => setDraft({ ...draft, parLevel: e.target.value })} inputMode="decimal" className={`${field} w-20 text-right`} /> : `${qtyFmt(i.parLevel)} ${i.unit}`}
                </td>
                <td className="p-3 text-right font-mono">{i.unitCost > 0 ? `${formatCop(i.unitCost)}/${i.unit}` : '—'}</td>
                <td className="p-3">{edit === i.id ? <input value={draft.supplier} onChange={(e) => setDraft({ ...draft, supplier: e.target.value })} className={field} /> : i.supplier || '—'}</td>
                <td className="p-3 text-right whitespace-nowrap">
                  {canAdjust && edit !== i.id && (
                    <button onClick={() => { setEdit(i.id); setDraft({ parLevel: String(i.parLevel), supplier: i.supplier || '' }); }} className="text-[rgb(var(--primary))] font-semibold">
                      {t('inv2.edit')}
                    </button>
                  )}
                  {edit === i.id && (
                    <span className="flex gap-2 justify-end">
                      <button
                        onClick={async () => {
                          await postJson(`/api/admin/inventory/items/${i.id}`, { parLevel: Number(draft.parLevel.replace(',', '.')) || 0, supplier: draft.supplier }, 'PATCH');
                          setEdit(null);
                          onChange();
                        }}
                        className="text-[rgb(var(--primary))] font-semibold"
                      >
                        {t('inv2.save')}
                      </button>
                      <button
                        onClick={async () => {
                          await postJson(`/api/admin/inventory/items/${i.id}`, { active: i.active === false }, 'PATCH');
                          setEdit(null);
                          onChange();
                        }}
                        className="text-[rgb(var(--muted))]"
                      >
                        {i.active === false ? t('inv2.activate') : t('inv2.deactivate')}
                      </button>
                    </span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};

const NewItem: React.FC<{ onDone: () => void }> = ({ onDone }) => {
  const { t } = useApp();
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ name: '', unit: 'g', parLevel: '', supplier: '', perishable: true });
  const [error, setError] = useState<string | null>(null);
  if (!open) return <button onClick={() => setOpen(true)} className="px-3 py-2 rounded-xl border border-white/15 text-xs font-semibold"><Plus size={12} className="inline mr-1" />{t('inv2.newItem')}</button>;
  return (
    <form
      className="card-lacquer rounded-2xl p-4 grid sm:grid-cols-6 gap-2 items-end"
      onSubmit={async (e) => {
        e.preventDefault();
        const r = await postJson('/api/admin/inventory/items', { name: f.name, unit: f.unit, parLevel: Number(f.parLevel.replace(',', '.')) || 0, supplier: f.supplier, perishable: f.perishable });
        if (!r.ok) return setError(r.error === 'SKU_TAKEN' ? t('inv2.errSku') : t('inv2.errSave'));
        setF({ name: '', unit: 'g', parLevel: '', supplier: '', perishable: true });
        setOpen(false);
        setError(null);
        onDone();
      }}
    >
      <label className="sm:col-span-2 text-[11px] space-y-1">{t('inv2.item')}<input required value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} className={field} /></label>
      <label className="text-[11px] space-y-1">{t('inv2.unit')}
        <select value={f.unit} onChange={(e) => setF({ ...f, unit: e.target.value })} className={field}>
          {['g', 'kg', 'ml', 'L', 'u'].map((u) => <option key={u} value={u}>{t(`inv2.unit_${u}`)}</option>)}
        </select>
      </label>
      <label className="text-[11px] space-y-1">{t('inv2.min')}<input value={f.parLevel} onChange={(e) => setF({ ...f, parLevel: e.target.value })} inputMode="decimal" className={field} /></label>
      <label className="text-[11px] space-y-1">{t('inv2.supplier')}<input value={f.supplier} onChange={(e) => setF({ ...f, supplier: e.target.value })} className={field} /></label>
      <button className="px-3 py-2 rounded-xl bg-[rgb(var(--primary))] text-[rgb(var(--on-primary))] text-xs font-bold">{t('inv2.create')}</button>
      <label className="sm:col-span-6 text-[11px] flex items-center gap-2"><input type="checkbox" checked={f.perishable} onChange={(e) => setF({ ...f, perishable: e.target.checked })} /> {t('inv2.perishable')}</label>
      {error && <p className="sm:col-span-6 text-xs text-[rgb(var(--accent))]">{error}</p>}
    </form>
  );
};

const ItemSelect: React.FC<{ items: Item[]; value: string; onChange: (id: string) => void }> = ({ items, value, onChange }) => {
  const { t } = useApp();
  return (
    <select value={value} onChange={(e) => onChange(e.target.value)} className={field}>
      <option value="">{t('inv2.pick')}</option>
      {items.map((i) => <option key={i.id} value={i.id}>{i.name} ({i.unit})</option>)}
    </select>
  );
};

const Done: React.FC<{ msg: string | null; error: string | null }> = ({ msg, error }) => (
  <>
    {msg && <p className="text-xs text-[rgb(var(--jade))]">{msg}</p>}
    {error && <p className="text-xs text-[rgb(var(--accent))]">{error}</p>}
  </>
);

const PurchaseTab: React.FC<{ items: Item[]; onDone: () => void }> = ({ items, onDone }) => {
  const { t } = useApp();
  const [supplier, setSupplier] = useState('');
  const [doc, setDoc] = useState('');
  const [lines, setLines] = useState([{ itemId: '', qty: '', total: '' }]);
  const [key, setKey] = useState(newKey);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const valid = lines.filter((l) => l.itemId && Number(l.qty.replace(',', '.')) > 0);
  const total = valid.reduce((a, l) => a + (Number(l.total.replace(/\D/g, '')) || 0), 0);
  return (
    <form
      className="card-lacquer rounded-2xl p-4 space-y-3"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setError(null);
        const r = await postJson('/api/admin/inventory/purchase', {
          supplier, documentRef: doc || undefined, key,
          lines: valid.map((l) => ({ itemId: l.itemId, qty: Number(l.qty.replace(',', '.')), totalCostMinor: Number(l.total.replace(/\D/g, '')) || 0 })),
        });
        setBusy(false);
        if (!r.ok) return setError(t('inv2.errSave'));
        setMsg(t('inv2.purchaseDone', { n: valid.length, v: formatCop(total) }));
        setLines([{ itemId: '', qty: '', total: '' }]);
        setDoc('');
        setKey(newKey());
        onDone();
      }}
    >
      <p className="text-[11px] text-[rgb(var(--muted))]">{t('inv2.purchaseHint')}</p>
      <div className="grid sm:grid-cols-2 gap-2">
        <label className="text-[11px] space-y-1">{t('inv2.supplier')}<input required minLength={2} value={supplier} onChange={(e) => setSupplier(e.target.value)} className={field} /></label>
        <label className="text-[11px] space-y-1">{t('inv2.docRef')}<input value={doc} onChange={(e) => setDoc(e.target.value)} className={field} /></label>
      </div>
      {lines.map((l, k) => {
        const it = items.find((i) => i.id === l.itemId);
        return (
          <div key={k} className="grid grid-cols-[2fr_1fr_1fr_auto] gap-2 items-end">
            <label className="text-[11px] space-y-1">{t('inv2.item')}<ItemSelect items={items} value={l.itemId} onChange={(v) => setLines(lines.map((x, j) => (j === k ? { ...x, itemId: v } : x)))} /></label>
            <label className="text-[11px] space-y-1">{t('inv2.qty')}{it ? ` (${it.unit})` : ''}<input value={l.qty} onChange={(e) => setLines(lines.map((x, j) => (j === k ? { ...x, qty: e.target.value } : x)))} inputMode="decimal" className={field} /></label>
            <label className="text-[11px] space-y-1">{t('inv2.paid')}<input value={l.total} onChange={(e) => setLines(lines.map((x, j) => (j === k ? { ...x, total: e.target.value } : x)))} inputMode="numeric" className={field} /></label>
            <button type="button" onClick={() => setLines(lines.length > 1 ? lines.filter((_, j) => j !== k) : lines)} className="p-2 text-[rgb(var(--muted))]" aria-label={t('inv2.remove')}><Trash2 size={14} /></button>
          </div>
        );
      })}
      <div className="flex flex-wrap gap-2 items-center">
        <button type="button" onClick={() => setLines([...lines, { itemId: '', qty: '', total: '' }])} className="px-3 py-2 rounded-xl border border-white/15 text-xs font-semibold"><Plus size={12} className="inline mr-1" />{t('inv2.addLine')}</button>
        <button disabled={busy || !valid.length || supplier.trim().length < 2} className="px-4 py-2 rounded-xl bg-[rgb(var(--primary))] text-[rgb(var(--on-primary))] text-xs font-bold disabled:opacity-40">
          {t('inv2.savePurchase', { v: formatCop(total) })}
        </button>
      </div>
      <Done msg={msg} error={error} />
    </form>
  );
};

const WasteTab: React.FC<{ items: Item[]; onDone: () => void }> = ({ items, onDone }) => {
  const { t } = useApp();
  const [f, setF] = useState({ itemId: '', qty: '', reason: 'expired', note: '' });
  const [key, setKey] = useState(newKey);
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const it = items.find((i) => i.id === f.itemId);
  return (
    <form
      className="card-lacquer rounded-2xl p-4 grid sm:grid-cols-4 gap-2 items-end"
      onSubmit={async (e) => {
        e.preventDefault();
        setError(null);
        const r = await postJson('/api/admin/inventory/waste', { itemId: f.itemId, qty: Number(f.qty.replace(',', '.')), reason: f.reason, note: f.note || undefined, key });
        if (!r.ok) return setError(f.reason === 'other' ? t('inv2.errNote') : t('inv2.errSave'));
        setMsg(t('inv2.wasteDone', { item: it?.name || '', q: `${f.qty} ${it?.unit || ''}` }));
        setF({ itemId: '', qty: '', reason: 'expired', note: '' });
        setKey(newKey());
        onDone();
      }}
    >
      <p className="sm:col-span-4 text-[11px] text-[rgb(var(--muted))]">{t('inv2.wasteHint')}</p>
      <label className="text-[11px] space-y-1">{t('inv2.item')}<ItemSelect items={items} value={f.itemId} onChange={(v) => setF({ ...f, itemId: v })} /></label>
      <label className="text-[11px] space-y-1">{t('inv2.qty')}{it ? ` (${it.unit})` : ''}<input required value={f.qty} onChange={(e) => setF({ ...f, qty: e.target.value })} inputMode="decimal" className={field} /></label>
      <label className="text-[11px] space-y-1">{t('inv2.reason')}
        <select value={f.reason} onChange={(e) => setF({ ...f, reason: e.target.value })} className={field}>
          {['expired', 'damaged', 'prep_error', 'returned_dish', 'staff_meal', 'other'].map((x) => <option key={x} value={x}>{t(`inv2.reason_${x}`)}</option>)}
        </select>
      </label>
      <label className="text-[11px] space-y-1">{t('inv2.note')}<input value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} className={field} /></label>
      <button disabled={!f.itemId || !(Number(f.qty.replace(',', '.')) > 0)} className="sm:col-span-4 justify-self-start px-4 py-2 rounded-xl bg-[rgb(var(--primary))] text-[rgb(var(--on-primary))] text-xs font-bold disabled:opacity-40">{t('inv2.saveWaste')}</button>
      <div className="sm:col-span-4"><Done msg={msg} error={error} /></div>
    </form>
  );
};

const CountTab: React.FC<{ items: Item[]; onDone: () => void }> = ({ items, onDone }) => {
  const { t } = useApp();
  const [counted, setCounted] = useState<Record<string, string>>({});
  const [note, setNote] = useState('');
  const [key, setKey] = useState(newKey);
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const lines = Object.entries(counted).filter(([, v]) => v.trim() !== '' && !Number.isNaN(Number(v.replace(',', '.'))));
  return (
    <form
      className="space-y-3"
      onSubmit={async (e) => {
        e.preventDefault();
        setError(null);
        const r = await postJson('/api/admin/inventory/count', { lines: lines.map(([itemId, v]) => ({ itemId, countedQty: Number(v.replace(',', '.')) })), note: note || undefined, key });
        if (!r.ok) return setError(t('inv2.errSave'));
        const diff = (r.data.movements as InventoryMovement[]).reduce((a, m) => a + m.valueMinor, 0);
        setMsg(t('inv2.countDone', { n: lines.length, v: formatCop(diff) }));
        setCounted({});
        setKey(newKey());
        onDone();
      }}
    >
      <p className="text-[11px] text-[rgb(var(--muted))]">{t('inv2.countHint')}</p>
      <div className="overflow-x-auto card-lacquer rounded-2xl">
        <table className="w-full text-xs">
          <thead className="text-[rgb(var(--muted))] text-left">
            <tr><th className="p-3">{t('inv2.item')}</th><th className="p-3 text-right">{t('inv2.system')}</th><th className="p-3">{t('inv2.counted')}</th><th className="p-3 text-right">{t('inv2.difference')}</th></tr>
          </thead>
          <tbody>
            {items.map((i) => {
              const v = counted[i.id] ?? '';
              const n = Number(v.replace(',', '.'));
              const diff = v.trim() !== '' && !Number.isNaN(n) ? n - i.onHand : null;
              return (
                <tr key={i.id} className="border-t border-white/5">
                  <td className="p-3">{i.name}{!i.countedAt && <span className="ml-2 text-[10px] text-amber-400">{t('inv2.firstCount')}</span>}</td>
                  <td className="p-3 text-right font-mono">{qtyFmt(i.onHand)} {i.unit}</td>
                  <td className="p-3"><input value={v} onChange={(e) => setCounted({ ...counted, [i.id]: e.target.value })} inputMode="decimal" className={`${field} w-28`} placeholder={i.unit} /></td>
                  <td className={`p-3 text-right font-mono ${diff !== null && diff < 0 ? 'text-[rgb(var(--accent))]' : ''}`}>{diff === null ? '' : `${diff > 0 ? '+' : ''}${qtyFmt(diff)} ${i.unit}`}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="flex flex-wrap gap-2 items-end">
        <label className="text-[11px] space-y-1 flex-1 min-w-[200px]">{t('inv2.note')}<input value={note} onChange={(e) => setNote(e.target.value)} className={field} /></label>
        <button disabled={!lines.length} className="px-4 py-2 rounded-xl bg-[rgb(var(--primary))] text-[rgb(var(--on-primary))] text-xs font-bold disabled:opacity-40">{t('inv2.saveCount', { n: lines.length })}</button>
      </div>
      <Done msg={msg} error={error} />
    </form>
  );
};

const RecipesTab: React.FC<{ items: Item[]; canAdjust: boolean }> = ({ items, canAdjust }) => {
  const { t } = useApp();
  const [dishes, setDishes] = useState<Dish[]>([]);
  const [open, setOpen] = useState<string | null>(null);
  const load = useCallback(async () => {
    const r = await fetch('/api/admin/recipes');
    if (r.ok) setDishes((await r.json()).dishes);
  }, []);
  useEffect(() => {
    load();
  }, [load]);
  const pctClass = (p: number | null) => (p === null ? 'text-[rgb(var(--muted))]' : p > 38 ? 'text-[rgb(var(--accent))]' : p > 32 ? 'text-amber-400' : 'text-[rgb(var(--jade))]');
  return (
    <div className="space-y-2">
      <p className="text-[11px] text-[rgb(var(--muted))]">{t('inv2.recipesHint')}</p>
      {dishes.map((d) => (
        <div key={d.id} className="card-lacquer rounded-2xl p-3 text-xs space-y-2">
          <button onClick={() => setOpen(open === d.id ? null : d.id)} className="w-full flex flex-wrap justify-between gap-2 text-left">
            <span className="font-semibold">
              {d.name}
              {d.availability?.soldOut && <span className="ml-2 text-[10px] text-[rgb(var(--accent))]">{t('menu.soldOutToday')}</span>}
              {!d.availability?.soldOut && !!d.availability?.soldOutModifiers.length && <span className="ml-2 text-[10px] text-amber-400">{t('inv2.someOptionsOut')}</span>}
            </span>
            <span className="flex flex-wrap gap-3">
              {!d.cost.hasRecipe ? (
                <span className="text-[rgb(var(--muted))]">{t('inv2.noRecipe')}</span>
              ) : (
                d.cost.variants.map((v) => (
                  <span key={v.modifierId || 'base'}>
                    {v.label && <span className="text-[rgb(var(--muted))]">{v.label}: </span>}
                    {formatCop(v.costMinor)} <span className={pctClass(v.foodCostPct)}>{v.foodCostPct === null ? '—' : `${v.foodCostPct.toLocaleString('es-CO')} %`}</span>
                  </span>
                ))
              )}
              {d.cost.incomplete && <span className="text-amber-400">{t('inv2.costIncomplete')}</span>}
            </span>
          </button>
          {open === d.id && <RecipeEditor dish={d} items={items} canAdjust={canAdjust} onSaved={load} />}
        </div>
      ))}
    </div>
  );
};

const RecipeEditor: React.FC<{ dish: Dish; items: Item[]; canAdjust: boolean; onSaved: () => void }> = ({ dish, items, canAdjust, onSaved }) => {
  const { t } = useApp();
  const [lines, setLines] = useState(dish.lines.map((l) => ({ sku: l.sku, qty: String(l.qty), modifierId: l.modifierId || '' })));
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const bySku = useMemo(() => new Map(items.map((i) => [i.sku, i])), [items]);
  const set = (k: number, patch: Partial<(typeof lines)[number]>) => setLines(lines.map((x, j) => (j === k ? { ...x, ...patch } : x)));
  if (!canAdjust) {
    return (
      <ul className="text-[11px] text-[rgb(var(--muted))] space-y-0.5">
        {dish.lines.map((l, k) => (
          <li key={k}>{bySku.get(l.sku)?.name || l.sku}: {qtyFmt(l.qty)} {bySku.get(l.sku)?.unit} {l.modifierId && `(${dish.modifiers.find((m) => m.id === l.modifierId)?.name})`}</li>
        ))}
      </ul>
    );
  }
  return (
    <form
      className="space-y-2 pt-2 border-t border-white/5"
      onSubmit={async (e) => {
        e.preventDefault();
        setError(null);
        const r = await postJson(`/api/admin/recipes/${dish.id}`, {
          lines: lines.filter((l) => l.sku && Number(l.qty.replace(',', '.')) > 0).map((l) => ({ sku: l.sku, qty: Number(l.qty.replace(',', '.')), modifierId: l.modifierId || null })),
        }, 'PUT');
        if (!r.ok) return setError(t('inv2.errSave'));
        setSaved(true);
        onSaved();
      }}
    >
      {lines.map((l, k) => (
        <div key={k} className="grid grid-cols-[2fr_1fr_1.5fr_auto] gap-2 items-center">
          <select value={l.sku} onChange={(e) => set(k, { sku: e.target.value })} className={field}>
            <option value="">{t('inv2.pick')}</option>
            {items.map((i) => <option key={i.sku} value={i.sku}>{i.name}</option>)}
          </select>
          <span className="flex items-center gap-1">
            <input value={l.qty} onChange={(e) => set(k, { qty: e.target.value })} inputMode="decimal" className={field} />
            <span className="text-[10px] text-[rgb(var(--muted))]">{bySku.get(l.sku)?.unit}</span>
          </span>
          <select value={l.modifierId} onChange={(e) => set(k, { modifierId: e.target.value })} className={field}>
            <option value="">{t('inv2.always')}</option>
            {dish.modifiers.map((m) => <option key={m.id} value={m.id}>{t('inv2.onlyWith', { o: m.name })}</option>)}
          </select>
          <button type="button" onClick={() => setLines(lines.filter((_, j) => j !== k))} className="p-2 text-[rgb(var(--muted))]" aria-label={t('inv2.remove')}><Trash2 size={14} /></button>
        </div>
      ))}
      <div className="flex flex-wrap gap-2 items-center">
        <button type="button" onClick={() => setLines([...lines, { sku: '', qty: '', modifierId: '' }])} className="px-3 py-2 rounded-xl border border-white/15 text-xs font-semibold"><Plus size={12} className="inline mr-1" />{t('inv2.addLine')}</button>
        <button className="px-4 py-2 rounded-xl bg-[rgb(var(--primary))] text-[rgb(var(--on-primary))] text-xs font-bold">{t('inv2.saveRecipe')}</button>
        {saved && <span className="text-[11px] text-[rgb(var(--jade))]">{t('inv2.saved')}</span>}
      </div>
      <p className="text-[10px] text-[rgb(var(--muted))]">{t('inv2.recipeUnitHint')}</p>
      {error && <p className="text-xs text-[rgb(var(--accent))]">{error}</p>}
    </form>
  );
};

const MovementsTab: React.FC<{ items: Item[] }> = ({ items }) => {
  const { t } = useApp();
  const [kind, setKind] = useState<string>('all');
  const [moves, setMoves] = useState<InventoryMovement[]>([]);
  useEffect(() => {
    fetch(`/api/admin/inventory/movements${kind === 'all' ? '' : `?kind=${kind}`}`)
      .then((r) => (r.ok ? r.json() : { movements: [] }))
      .then((d) => setMoves(d.movements));
  }, [kind]);
  const byId = new Map(items.map((i) => [i.id, i]));
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        {['all', 'purchase', 'waste', 'count', 'sale', 'sale_reversal'].map((k) => (
          <button key={k} onClick={() => setKind(k)} className={chip(kind === k)}>{t(`inv2.kind_${k}`)}</button>
        ))}
      </div>
      {moves.length === 0 && <p className="text-xs text-[rgb(var(--muted))]">{t('inv2.noMoves')}</p>}
      <div className="overflow-x-auto card-lacquer rounded-2xl">
        <table className="w-full text-xs">
          <tbody>
            {moves.map((m) => {
              const i = byId.get(m.itemId);
              return (
                <tr key={m.id} className="border-t border-white/5 first:border-t-0">
                  <td className="p-3 text-[rgb(var(--muted))] whitespace-nowrap">{new Date(m.createdAt).toLocaleString('es-CO', { dateStyle: 'short', timeStyle: 'short' })}</td>
                  <td className="p-3">{t(`inv2.kind_${m.kind}`)}</td>
                  <td className="p-3 font-semibold">{i?.name || m.sku}</td>
                  <td className={`p-3 text-right font-mono ${m.qtyDelta < 0 ? 'text-[rgb(var(--accent))]' : 'text-[rgb(var(--jade))]'}`}>{m.qtyDelta > 0 ? '+' : ''}{qtyFmt(m.qtyDelta)} {i?.unit}</td>
                  <td className="p-3 text-right font-mono">{formatCop(m.valueMinor)}</td>
                  <td className="p-3 text-[rgb(var(--muted))]">{m.reason ? t(`inv2.reason_${m.reason}`) : ''}{m.supplier || ''}{m.note ? ` · ${m.note}` : ''}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
};
