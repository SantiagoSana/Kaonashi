// KAONASHI — electronic payroll (nómina electrónica) through an authorized provider (adapter pattern).
// This system never builds the DIAN XML, signs it or computes a CUNE: it sends the approved payroll to the provider
// and keeps the status and id the provider returns. Corrections go as the provider's adjustment note.
// A real provider = one more class implementing PayrollProvider, written from its current official documentation
// and tested in its sandbox first.
import crypto from 'node:crypto';

export interface PayrollSubmission {
  /** Same key on every retry: the provider must not create a second document. */
  idempotencyKey: string;
  period: { start: string; end: string };
  employees: { employeeId: string; name: string; earningsMinor: number; deductionsMinor: number; netMinor: number; lines: { code: string; amountMinor: number }[] }[];
  /** Adjustment of a document already accepted. */
  adjusts?: { externalId: string; reason: string };
}

export interface PayrollSubmitResult {
  status: 'accepted' | 'rejected' | 'pending';
  externalId?: string;
  rejectReason?: string;
}

export interface PayrollProvider {
  readonly name: string;
  submit(req: PayrollSubmission): Promise<PayrollSubmitResult>;
}

/** Development and tests. Transmits nothing. */
export class SimulatedPayrollProvider implements PayrollProvider {
  readonly name = 'simulated';
  private seen = new Map<string, PayrollSubmitResult>();
  down = false;
  async submit(req: PayrollSubmission): Promise<PayrollSubmitResult> {
    if (this.down) throw new Error('PROVIDER_UNAVAILABLE');
    const prior = this.seen.get(req.idempotencyKey);
    if (prior) return prior;
    const result: PayrollSubmitResult = !req.employees.length
      ? { status: 'rejected', rejectReason: 'Nómina sin empleados' }
      : { status: 'accepted', externalId: `${req.adjusts ? 'SIM-NA' : 'SIM-NE'}-${crypto.createHash('sha256').update(req.idempotencyKey).digest('hex').slice(0, 10)}` };
    this.seen.set(req.idempotencyKey, result);
    return result;
  }
}

let provider: PayrollProvider | null | undefined;
/**
 * PAYROLL_PROVIDER: none (default in production: Kaonashi does not transmit electronic payroll today) or simulated
 * (only outside production). A real provider is added when the accountant chooses one.
 */
export function getPayrollProvider(): PayrollProvider | null {
  if (provider !== undefined) return provider;
  const prod = process.env.APP_ENV === 'production';
  const choice = process.env.PAYROLL_PROVIDER || (prod ? 'none' : 'simulated');
  provider = choice === 'simulated' && !prod ? new SimulatedPayrollProvider() : null;
  return provider;
}
/** Tests only. */
export function setPayrollProvider(p: PayrollProvider | null | undefined) {
  provider = p;
}
