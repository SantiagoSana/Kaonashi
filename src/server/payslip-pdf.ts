// KAONASHI — payslip (desprendible de pago) as a PDF. Only the employee's own lines: never the employer's costs
// and never full ids or account numbers (Ley 1581).
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from 'pdf-lib';
import type { PayResult } from '../lib/payroll';
import { cop } from '../lib/payroll';

export interface PayslipInput {
  restaurantName: string;
  period: { start: string; end: string; status: string };
  employee: { name: string; position: string; doc: string | null };
  result: PayResult;
  payment: { date: string; method: string } | null;
  /** Paid in cash: leave a line for the person to sign that they received it. */
  cashReceipt?: boolean;
  /** The parallel trial: the accountant's method is still the official one. */
  trial: boolean;
  /** Not approved yet. */
  draft?: boolean;
}

const INK = rgb(0.1, 0.07, 0.06);
const PAPER = rgb(0.99, 0.97, 0.94);
const GOLD = rgb(0.78, 0.6, 0.33);
const MUTED = rgb(0.45, 0.4, 0.36);
const RED = rgb(0.62, 0.16, 0.13);

/** The standard PDF fonts only speak WinAnsi: keep Spanish accents, replace the few symbols they lack. */
export function pdfSafe(s: string): string {
  return s
    .replace(/[−–—]/g, '-')
    .replace(/≥/g, '>=')
    .replace(/≤/g, '<=')
    .replace(/[  ]/g, ' ')
    .replace(/[^\x20-\x7e¡-ÿ•×÷]/g, '');
}

function wrap(text: string, font: PDFFont, size: number, width: number): string[] {
  const out: string[] = [];
  let line = '';
  for (const word of pdfSafe(text).split(' ')) {
    const next = line ? `${line} ${word}` : word;
    if (font.widthOfTextAtSize(next, size) > width && line) {
      out.push(line);
      line = word;
    } else line = next;
  }
  if (line) out.push(line);
  return out;
}

export async function payslipPdf(input: PayslipInput): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.setTitle(pdfSafe(`Comprobante de pago ${input.employee.name} ${input.period.start}`));
  doc.setAuthor(pdfSafe(input.restaurantName));
  const regular = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const serif = await doc.embedFont(StandardFonts.TimesRoman);
  let page: PDFPage = doc.addPage([595, 842]); // A4
  const W = 595;
  const M = 48;
  let y = 842;

  const text = (s: string, x: number, yy: number, size = 10, font = regular, color = INK) => page.drawText(pdfSafe(s), { x, y: yy, size, font, color });
  const right = (s: string, xr: number, yy: number, size = 10, font = regular, color = INK) => {
    const t = pdfSafe(s);
    page.drawText(t, { x: xr - font.widthOfTextAtSize(t, size), y: yy, size, font, color });
  };
  const ensure = (h: number) => {
    if (y - h < 70) {
      page = doc.addPage([595, 842]);
      page.drawRectangle({ x: 0, y: 0, width: W, height: 842, color: PAPER });
      y = 842 - M;
    }
  };

  page.drawRectangle({ x: 0, y: 0, width: W, height: 842, color: PAPER });
  page.drawRectangle({ x: 0, y: 842 - 96, width: W, height: 96, color: INK });
  text('KAONASHI', M, 842 - 50, 26, serif, GOLD);
  text('Eres lo que comes', M, 842 - 70, 10, regular, rgb(0.85, 0.8, 0.72));
  right('Comprobante de pago de nómina', W - M, 842 - 46, 12, bold, rgb(0.95, 0.92, 0.86));
  right(`Periodo ${input.period.start} a ${input.period.end}`, W - M, 842 - 64, 10, regular, rgb(0.85, 0.8, 0.72));
  y = 842 - 96 - 32;

  if (input.draft) {
    page.drawRectangle({ x: M, y: y - 8, width: W - 2 * M, height: 24, color: rgb(0.98, 0.9, 0.86) });
    text('Prenómina sin aprobar: borrador.', M + 10, y, 10, bold, RED);
    y -= 32;
  }
  if (input.trial) {
    page.drawRectangle({ x: M, y: y - 8, width: W - 2 * M, height: 24, color: rgb(0.98, 0.9, 0.86) });
    text('Periodo de prueba en paralelo: documento de verificación, no oficial.', M + 10, y, 10, bold, RED);
    y -= 32;
  }

  text(input.employee.name, M, y, 14, bold);
  y -= 16;
  text([input.employee.position, input.employee.doc ? `Documento ${input.employee.doc}` : null, `${input.result.activeDays} días en el periodo`].filter(Boolean).join(' · '), M, y, 10, regular, MUTED);
  y -= 28;

  const section = (title: string, group: 'earning' | 'deduction') => {
    const lines = input.result.lines.filter((l) => l.group === group);
    ensure(40);
    text(title, M, y, 11, bold, GOLD);
    y -= 6;
    page.drawLine({ start: { x: M, y }, end: { x: W - M, y }, thickness: 0.6, color: GOLD });
    y -= 16;
    if (!lines.length) {
      text('Sin conceptos', M, y, 9, regular, MUTED);
      y -= 18;
    }
    for (const l of lines) {
      const f = wrap(l.formula, regular, 8, W - 2 * M - 120);
      ensure(14 + f.length * 10);
      text(l.label, M, y, 10, bold);
      right(cop(l.amountMinor), W - M, y, 10, bold);
      y -= 12;
      for (const fl of f) {
        text(fl, M, y, 8, regular, MUTED);
        y -= 10;
      }
      y -= 6;
    }
    const total = lines.reduce((a, l) => a + l.amountMinor, 0);
    right(`Total ${group === 'earning' ? 'devengado' : 'deducciones'}: ${cop(total)}`, W - M, y, 10, bold);
    y -= 26;
  };
  section('Devengado', 'earning');
  section('Deducciones', 'deduction');

  ensure(60);
  page.drawRectangle({ x: M, y: y - 14, width: W - 2 * M, height: 36, color: INK });
  text('Neto a pagar', M + 14, y, 13, bold, rgb(0.95, 0.92, 0.86));
  right(cop(input.result.totals.netMinor), W - M - 14, y, 16, bold, GOLD);
  y -= 44;
  if (input.payment) {
    const how: Record<string, string> = { nequi: 'Nequi', daviplata: 'Daviplata', transfer: 'transferencia', cash: 'efectivo', mixed: 'Nequi o efectivo' };
    text(`Pagado el ${input.payment.date} por ${how[input.payment.method] || 'otro medio'}.`, M, y, 9, regular, MUTED);
    y -= 14;
  }
  text(`Base de cotización (IBC): ${cop(input.result.ibcMinor)}`, M, y, 9, regular, MUTED);
  y -= 20;
  for (const n of input.result.notes) {
    for (const l of wrap(`• ${n}`, regular, 8, W - 2 * M)) {
      ensure(12);
      text(l, M, y, 8, regular, MUTED);
      y -= 10;
    }
  }
  if (input.cashReceipt) {
    page.drawLine({ start: { x: M, y: 92 }, end: { x: M + 220, y: 92 }, thickness: 0.6, color: MUTED });
    page.drawLine({ start: { x: W - M - 160, y: 92 }, end: { x: W - M, y: 92 }, thickness: 0.6, color: MUTED });
    page.drawText(pdfSafe('Recibí conforme, en efectivo'), { x: M, y: 80, size: 8, font: regular, color: MUTED });
    page.drawText(pdfSafe('Fecha'), { x: W - M - 160, y: 80, size: 8, font: regular, color: MUTED });
  }
  page.drawText(pdfSafe(`${input.restaurantName} · Si algo no coincide, cuéntanoslo: lo revisamos juntos.`), { x: M, y: 40, size: 8, font: regular, color: MUTED });
  return doc.save();
}
