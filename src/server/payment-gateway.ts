// KAONASHI — online payments through a gateway (adapter pattern).
// Built from Wompi's official Colombia documentation (docs.wompi.co, Dec 2026): Web Checkout with an integrity
// signature, "transaction.updated" events signed with the events secret, the transactions API and the refunds API.
// The browser never confirms a payment: only a verified event does.
import crypto from 'crypto';
import { demoFeaturesOn } from '../lib/security/demo-features';

export type GatewayStatus = 'PENDING' | 'APPROVED' | 'DECLINED' | 'VOIDED' | 'ERROR';

export interface GatewayTransaction {
  id: string;
  reference: string;
  status: GatewayStatus;
  amountInCents: number;
  currency: string;
  paymentMethodType?: string;
}

export interface CheckoutRequest {
  reference: string;
  amountInCents: number;
  currency: 'COP';
  redirectUrl: string;
  /** ISO 8601 UTC. After it the checkout link stops working. */
  expiresAt: string;
}

export type ParsedEvent = { ok: true; tx: GatewayTransaction } | { ok: false; reason: 'BAD_SIGNATURE' | 'WRONG_ENVIRONMENT' | 'IGNORED_EVENT' | 'MALFORMED' };

export interface RefundRequest {
  transactionId: string;
  amountInCents: number;
  reason: string;
  /** Our refund id, so the gateway's records can be matched to ours. */
  reference: string;
}
export interface RefundResult {
  status: 'APPROVED' | 'PENDING' | 'DECLINED' | 'ERROR';
  id?: string;
  message?: string;
}

export interface PaymentGateway {
  readonly name: 'wompi' | 'simulated';
  readonly environment: 'test' | 'prod' | 'simulated';
  checkoutUrl(req: CheckoutRequest): string;
  /** Verifies the signature of an event sent to our webhook and extracts the transaction. */
  parseEvent(body: any, headers: Record<string, string | string[] | undefined>): ParsedEvent;
  getTransaction(id: string): Promise<GatewayTransaction | null>;
  refund(req: RefundRequest): Promise<RefundResult>;
}

const sha256 = (s: string) => crypto.createHash('sha256').update(s, 'utf8').digest('hex');
/** Constant-time comparison of two hex digests (case-insensitive: Wompi's examples use upper case). */
function sameHex(a: string, b: string): boolean {
  const x = Buffer.from(String(a || '').toLowerCase());
  const y = Buffer.from(String(b || '').toLowerCase());
  return x.length === y.length && x.length > 0 && crypto.timingSafeEqual(x, y);
}
const pick = (obj: any, path: string) => path.split('.').reduce((o, k) => (o == null ? undefined : o[k]), obj);
const STATUSES: GatewayStatus[] = ['PENDING', 'APPROVED', 'DECLINED', 'VOIDED', 'ERROR'];

function toTx(t: any): GatewayTransaction | null {
  if (!t || typeof t.id !== 'string' || typeof t.reference !== 'string' || !STATUSES.includes(t.status) || !Number.isInteger(t.amount_in_cents)) return null;
  return { id: t.id, reference: t.reference, status: t.status, amountInCents: t.amount_in_cents, currency: String(t.currency || ''), paymentMethodType: t.payment_method_type ? String(t.payment_method_type) : undefined };
}

export interface WompiKeys {
  publicKey: string;
  privateKey: string;
  eventsSecret: string;
  integritySecret: string;
}

export class WompiGateway implements PaymentGateway {
  readonly name = 'wompi' as const;
  readonly environment: 'test' | 'prod';
  private readonly api: string;

  constructor(private keys: WompiKeys, private fetchImpl: typeof fetch = fetch) {
    const env = keys.publicKey.startsWith('pub_prod_') ? 'prod' : 'test';
    // Keys of different environments must never be mixed.
    const expected = env === 'prod' ? ['pub_prod_', 'prv_prod_', 'prod_events_', 'prod_integrity_'] : ['pub_test_', 'prv_test_', 'test_events_', 'test_integrity_'];
    const given = [keys.publicKey, keys.privateKey, keys.eventsSecret, keys.integritySecret];
    if (!given.every((k, i) => k.startsWith(expected[i]))) throw new Error('WOMPI_KEYS_MISMATCH');
    this.environment = env;
    this.api = env === 'prod' ? 'https://production.wompi.co/v1' : 'https://sandbox.wompi.co/v1';
  }

  /** <reference><amount_in_cents><currency>[<expiration-time>]<integrity secret>, SHA-256. */
  integritySignature(reference: string, amountInCents: number, currency: string, expiresAt?: string) {
    return sha256(`${reference}${amountInCents}${currency}${expiresAt || ''}${this.keys.integritySecret}`);
  }

  checkoutUrl(req: CheckoutRequest): string {
    const p = new URLSearchParams();
    p.set('public-key', this.keys.publicKey);
    p.set('currency', req.currency);
    p.set('amount-in-cents', String(req.amountInCents));
    p.set('reference', req.reference);
    p.set('signature:integrity', this.integritySignature(req.reference, req.amountInCents, req.currency, req.expiresAt));
    p.set('redirect-url', req.redirectUrl);
    p.set('expiration-time', req.expiresAt);
    return `https://checkout.wompi.co/p/?${p.toString()}`;
  }

  /**
   * checksum = SHA-256( values of signature.properties (read under data) + timestamp + events secret ).
   * The header X-Event-Checksum, when present, must carry the same value.
   */
  parseEvent(body: any, headers: Record<string, string | string[] | undefined>): ParsedEvent {
    if (!body || typeof body !== 'object' || !body.signature || !Array.isArray(body.signature.properties) || body.timestamp == null) return { ok: false, reason: 'MALFORMED' };
    const props: string[] = body.signature.properties;
    if (!props.length || props.some((x) => typeof x !== 'string')) return { ok: false, reason: 'MALFORMED' };
    const values = props.map((path) => pick(body.data, path));
    if (values.some((v) => v === undefined || v === null || typeof v === 'object')) return { ok: false, reason: 'MALFORMED' };
    const computed = sha256(`${values.join('')}${body.timestamp}${this.keys.eventsSecret}`);
    if (!sameHex(computed, body.signature.checksum)) return { ok: false, reason: 'BAD_SIGNATURE' };
    const header = headers['x-event-checksum'];
    if (header && !sameHex(computed, Array.isArray(header) ? header[0] : header)) return { ok: false, reason: 'BAD_SIGNATURE' };
    if (body.environment && body.environment !== this.environment) return { ok: false, reason: 'WRONG_ENVIRONMENT' };
    if (body.event !== 'transaction.updated') return { ok: false, reason: 'IGNORED_EVENT' };
    const tx = toTx(body.data?.transaction);
    return tx ? { ok: true, tx } : { ok: false, reason: 'MALFORMED' };
  }

  async getTransaction(id: string): Promise<GatewayTransaction | null> {
    if (!/^[A-Za-z0-9_-]{4,80}$/.test(id)) return null;
    const r = await this.fetchImpl(`${this.api}/transactions/${encodeURIComponent(id)}`, { headers: { Authorization: `Bearer ${this.keys.privateKey}` } });
    if (!r.ok) return null;
    return toTx((await r.json())?.data);
  }

  /** POST /v1/refunds with the private key; total or partial amount of an approved transaction. */
  async refund(req: RefundRequest): Promise<RefundResult> {
    try {
      const r = await this.fetchImpl(`${this.api}/refunds`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${this.keys.privateKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ transaction_id: req.transactionId, amount_in_cents: req.amountInCents, reason: req.reason.slice(0, 200), reference: req.reference }),
      });
      const d: any = await r.json().catch(() => ({}));
      if (!r.ok) return { status: 'DECLINED', message: String(d?.error?.reason || d?.error?.type || `HTTP ${r.status}`).slice(0, 200) };
      const st = String(d?.data?.status || 'PENDING').toUpperCase();
      return { status: st === 'APPROVED' ? 'APPROVED' : st === 'DECLINED' ? 'DECLINED' : st === 'ERROR' ? 'ERROR' : 'PENDING', id: d?.data?.id ? String(d.data.id) : undefined };
    } catch {
      return { status: 'ERROR', message: 'GATEWAY_UNREACHABLE' };
    }
  }
}

/**
 * Development and tests only (never in production): the checkout link opens /pago-simulado, where someone presses
 * approve or decline. Events are signed with an HMAC so the same verification path is exercised.
 */
export class SimulatedGateway implements PaymentGateway {
  readonly name = 'simulated' as const;
  readonly environment = 'simulated' as const;
  /** Tests can make refunds fail. */
  refundOutcome: RefundResult['status'] = 'APPROVED';
  readonly transactions = new Map<string, GatewayTransaction>();
  constructor(private secret: string) {}

  sign(reference: string, amountInCents: number) {
    return crypto.createHmac('sha256', this.secret).update(`${reference}|${amountInCents}`).digest('hex');
  }
  checkoutUrl(req: CheckoutRequest): string {
    const p = new URLSearchParams({ ref: req.reference, amount: String(req.amountInCents), sig: this.sign(req.reference, req.amountInCents), back: req.redirectUrl });
    return `/pago-simulado?${p.toString()}`;
  }
  /** Builds the event the simulated checkout sends, signed like Wompi's (same algorithm, local secret). */
  event(tx: GatewayTransaction) {
    const timestamp = Math.floor(Date.now() / 1000);
    const properties = ['transaction.id', 'transaction.status', 'transaction.amount_in_cents'];
    const checksum = sha256(`${tx.id}${tx.status}${tx.amountInCents}${timestamp}${this.secret}`);
    this.transactions.set(tx.id, tx);
    return {
      event: 'transaction.updated', environment: 'simulated', timestamp, signature: { properties, checksum },
      data: { transaction: { id: tx.id, reference: tx.reference, status: tx.status, amount_in_cents: tx.amountInCents, currency: tx.currency, payment_method_type: tx.paymentMethodType } },
    };
  }
  parseEvent(body: any): ParsedEvent {
    if (!body?.signature || body.timestamp == null) return { ok: false, reason: 'MALFORMED' };
    const t = body.data?.transaction;
    const computed = sha256(`${t?.id}${t?.status}${t?.amount_in_cents}${body.timestamp}${this.secret}`);
    if (!sameHex(computed, body.signature.checksum)) return { ok: false, reason: 'BAD_SIGNATURE' };
    if (body.event !== 'transaction.updated') return { ok: false, reason: 'IGNORED_EVENT' };
    const tx = toTx(t);
    return tx ? { ok: true, tx } : { ok: false, reason: 'MALFORMED' };
  }
  async getTransaction(id: string) {
    return this.transactions.get(id) || null;
  }
  async refund(req: RefundRequest): Promise<RefundResult> {
    return { status: this.refundOutcome, id: this.refundOutcome === 'APPROVED' ? `sim_rf_${req.reference.slice(-10)}` : undefined, message: this.refundOutcome === 'APPROVED' ? undefined : 'Reembolso simulado rechazado' };
  }
}

let gateway: PaymentGateway | null | undefined;
/**
 * PAYMENT_GATEWAY=wompi needs WOMPI_PUBLIC_KEY, WOMPI_PRIVATE_KEY, WOMPI_EVENTS_SECRET and WOMPI_INTEGRITY_SECRET of
 * the same environment. simulated works only outside production and where the demo features are on
 * (lib/security/demo-features: on Vercel that needs SEED_PROFILE=demo-academico). Without a usable gateway, online payment is hidden.
 */
export function getPaymentGateway(): PaymentGateway | null {
  if (gateway !== undefined) return gateway;
  const prod = process.env.APP_ENV === 'production';
  const choice = process.env.PAYMENT_GATEWAY || (prod ? 'none' : 'simulated');
  gateway = null;
  if (choice === 'wompi') {
    const keys = { publicKey: process.env.WOMPI_PUBLIC_KEY || '', privateKey: process.env.WOMPI_PRIVATE_KEY || '', eventsSecret: process.env.WOMPI_EVENTS_SECRET || '', integritySecret: process.env.WOMPI_INTEGRITY_SECRET || '' };
    try {
      gateway = new WompiGateway(keys);
    } catch {
      console.warn('[payments] Wompi keys missing or from different environments: online payment disabled');
    }
  } else if (choice === 'simulated' && !prod && demoFeaturesOn()) {
    gateway = new SimulatedGateway(process.env.WEBHOOK_HMAC_SECRET || 'kaonashi_dev_webhook_hmac_secret_key_12345');
  }
  return gateway;
}
/** Tests only. */
export function setPaymentGateway(g: PaymentGateway | null | undefined) {
  gateway = g;
}
