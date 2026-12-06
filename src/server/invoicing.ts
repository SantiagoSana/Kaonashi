// KAONASHI — electronic invoicing through an authorized provider (adapter pattern).
// This system never signs, builds DIAN XML or computes a CUFE: it sends the sale to the provider and keeps the
// status and number the provider returns. Adding a real provider = one more class that implements InvoicingProvider,
// written from that provider's current official documentation and tested in its sandbox first.
import crypto from 'crypto';
import type { InvoiceDocument, InvoiceDocumentKind, InvoiceLine, InvoiceStatus } from '../lib/types';
import type { Store } from './store';

export interface IssueRequest {
  /** The same key on every retry: the provider must not create a second document. */
  idempotencyKey: string;
  kind: InvoiceDocumentKind;
  orderNumber: string;
  currency: 'COP';
  lines: InvoiceLine[];
  totalMinor: number;
  buyer?: InvoiceDocument['buyer'];
  /** Credit notes: the provider's id/number of the document being corrected. */
  related?: { providerId?: string; number?: string };
  reason?: string;
}

export interface IssueResult {
  status: Exclude<InvoiceStatus, 'pending'> | 'pending';
  providerId?: string;
  number?: string;
  receiptUrl?: string;
  rejectReason?: string;
}

export interface InvoicingProvider {
  readonly name: string;
  /** false = a person issues the document in the provider's own software and types its number here. */
  readonly automatic: boolean;
  issue(req: IssueRequest): Promise<IssueResult>;
}

/** Development and tests. Never use it for real sales: it transmits nothing. */
export class SimulatedInvoicingProvider implements InvoicingProvider {
  readonly name = 'simulated';
  readonly automatic = true;
  private issued = new Map<string, IssueResult>();
  /** Tests can make the provider look down to exercise the retry queue. */
  down = false;

  async issue(req: IssueRequest): Promise<IssueResult> {
    if (this.down) throw new Error('PROVIDER_UNAVAILABLE');
    const seen = this.issued.get(req.idempotencyKey);
    if (seen) return seen;
    let result: IssueResult;
    if (req.totalMinor <= 0 || !req.lines.length) result = { status: 'rejected', rejectReason: 'Documento sin valor' };
    else if (req.kind === 'factura_electronica' && !req.buyer) result = { status: 'rejected', rejectReason: 'La factura electrónica requiere los datos del comprador' };
    else if (req.kind === 'nota_credito' && !req.related?.providerId) result = { status: 'rejected', rejectReason: 'La nota crédito requiere el documento original' };
    else {
      const prefix = req.kind === 'pos_electronico' ? 'SIM-POS' : req.kind === 'factura_electronica' ? 'SIM-FE' : 'SIM-NC';
      const n = parseInt(crypto.createHash('sha256').update(req.idempotencyKey).digest('hex').slice(0, 8), 16) % 1000000;
      result = { status: 'accepted', providerId: `sim_${crypto.randomUUID()}`, number: `${prefix}-${String(n).padStart(6, '0')}` };
    }
    this.issued.set(req.idempotencyKey, result);
    return result;
  }
}

/**
 * The till charges here and the document is issued in the software Kaonashi already uses (Vector POS).
 * The document waits as "pending" until someone types the number Vector POS gave it.
 * Replace with an automatic adapter once the provider's official API documentation is available.
 */
export class ManualInvoicingProvider implements InvoicingProvider {
  readonly name = 'manual';
  readonly automatic = false;
  async issue(): Promise<IssueResult> {
    return { status: 'pending' };
  }
}

let provider: InvoicingProvider | null = null;
export function getInvoicingProvider(): InvoicingProvider {
  if (provider) return provider;
  const choice = process.env.INVOICING_PROVIDER || (process.env.APP_ENV === 'production' ? 'manual' : 'simulated');
  provider = choice === 'manual' ? new ManualInvoicingProvider() : new SimulatedInvoicingProvider();
  return provider;
}
/** Tests only. */
export function setInvoicingProvider(p: InvoicingProvider | null) {
  provider = p;
}

export const MAX_INVOICE_ATTEMPTS = 8;

/** Sends a pending document to the provider. Safe to call again: the idempotency key protects against duplicates. */
export async function dispatchInvoice(store: Store, id: string): Promise<InvoiceDocument | null> {
  const p = getInvoicingProvider();
  const doc = await store.invoices.get(id);
  if (!doc || doc.status === 'accepted' || doc.status === 'rejected') return doc;
  if (!p.automatic || doc.provider !== p.name) return doc;
  const nowIso = new Date().toISOString();
  let related: IssueRequest['related'];
  if (doc.relatedInvoiceId) {
    const orig = await store.invoices.get(doc.relatedInvoiceId);
    related = orig ? { providerId: orig.providerId, number: orig.number } : undefined;
  }
  try {
    const r = await p.issue({ idempotencyKey: doc.idempotencyKey, kind: doc.kind, orderNumber: doc.orderNumber, currency: 'COP', lines: doc.lines, totalMinor: doc.totalMinor, buyer: doc.buyer, related, reason: doc.reason });
    return await store.invoices.update(doc.id, {
      status: r.status, providerId: r.providerId, number: r.number, receiptUrl: r.receiptUrl, rejectReason: r.rejectReason ?? null,
      attempts: doc.attempts + 1, lastAttemptAt: nowIso, updatedAt: nowIso,
    });
  } catch (err) {
    // Provider down or network error: the document stays pending and the queue retries it.
    return await store.invoices.update(doc.id, { status: 'pending', rejectReason: 'PROVIDER_UNAVAILABLE', attempts: doc.attempts + 1, lastAttemptAt: nowIso, updatedAt: nowIso });
  }
}

/** Cron: retries automatic documents still pending, a bounded number of times. */
export async function retryPendingInvoices(store: Store, restaurantId: string): Promise<number> {
  const p = getInvoicingProvider();
  if (!p.automatic) return 0;
  const pending = await store.invoices.find({ restaurantId, status: 'pending', provider: p.name }, { limit: 50 });
  let n = 0;
  for (const d of pending) {
    if (d.attempts >= MAX_INVOICE_ATTEMPTS) continue;
    await dispatchInvoice(store, d.id);
    n++;
  }
  return n;
}
