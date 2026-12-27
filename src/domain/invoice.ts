/**
 * Tax invoices and credit notes (brief rule 10, section 7), as ZATCA's e-invoicing generation
 * phase asks: the E-Invoicing Implementation Resolution of 2023-05-19 (Annex 1, the solution;
 * Annex 2, the fields), the E-Invoicing Detailed Guidelines (version 2, May 2023) and, for the QR
 * code, the Electronic Invoice Security Features Implementation Standards (version 1.2, section
 * 4.1). File names follow the Electronic Invoice XML Implementation Standard (version 1.2,
 * section 14).
 *
 * Individuals get a simplified tax invoice, company accounts a tax invoice with their name,
 * address and VAT number. Numbers run per shop and type without gaps (INV-12, CN-3) and are
 * never reused. An invoice is never changed: a cancelled order's invoice is put right with a
 * credit note.
 */
import { addDays, riyadhMoment, type Day } from './calendar';
import type { Discount } from './offer';
import { vatIncluded } from './order';
import { toLatinDigits } from './phone';
import type { VatStatus } from './shop';

export const INVOICE_TYPES = ['invoice', 'credit_note'] as const;
export type InvoiceType = (typeof INVOICE_TYPES)[number];

/** simplified: ZATCA's simplified tax invoice (B2C); standard: its tax invoice (B2B). */
export const INVOICE_KINDS = ['simplified', 'standard'] as const;
export type InvoiceKind = (typeof INVOICE_KINDS)[number];

// ---------------------------------------------------------------------------
// Numbers

const PREFIX: Record<InvoiceType, string> = { invoice: 'INV', credit_note: 'CN' };

/** The invoice reference number (IRN) as printed: INV-12, CN-3. */
export function invoiceNumber(type: InvoiceType, n: number): string {
  return `${PREFIX[type]}-${n}`;
}

/** A number as typed or linked: "INV-12", "inv12", "CN-3", in Latin or Arabic digits. */
export function parseInvoiceNumber(typed: string): { type: InvoiceType; number: number } | null {
  const match = /^(INV|CN)\s*-?\s*(\d{1,9})$/i.exec(toLatinDigits(typed).trim());
  if (!match) return null;
  const number = Number(match[2]);
  if (number < 1) return null;
  return { type: match[1]!.toUpperCase() === 'CN' ? 'credit_note' : 'invoice', number };
}

/** Individuals get a simplified tax invoice; company accounts a tax invoice (rule 10). */
export function invoiceKind(company: boolean): InvoiceKind {
  return company ? 'standard' : 'simplified';
}

// ---------------------------------------------------------------------------
// Which orders owe an invoice, and what it needs

/**
 * Whether an order owes a tax invoice (decision 351): it charges something and wasn't cancelled; the
 * shop is registered for VAT, or hasn't said that it isn't; and it was taken since the shop's
 * invoices start (`invoicesFrom`: the owner left those before without one). The list in Finance asks
 * the database the same (src/server/invoices.ts).
 */
export function owesInvoice(order: { total: number; cancelled: boolean; takenAt: Date }, shop: { vat: VatStatus; invoicesFrom: Date | null }): boolean {
  if (order.cancelled || order.total <= 0 || shop.vat === 'notRegistered') return false;
  return shop.invoicesFrom === null || order.takenAt >= shop.invoicesFrom;
}

/**
 * What the shop has yet to give before it can issue an invoice (Annex 2, fields 4.2, 4.3 and
 * 5.2): its VAT number; the address of the showroom that issues it; and, for a company, the
 * company's address. Until then the order has no invoice, and the order page says what is missing.
 */
export type InvoiceGap = 'vatNumber' | 'address' | 'buyerAddress';

export function invoiceGaps(input: { vatNumber: string | null; address: string | null; company: boolean; buyerAddress: string | null }): InvoiceGap[] {
  const gaps: InvoiceGap[] = [];
  if (!input.vatNumber) gaps.push('vatNumber');
  if (!input.address?.trim()) gaps.push('address');
  if (input.company && !input.buyerAddress?.trim()) gaps.push('buyerAddress');
  return gaps;
}

// ---------------------------------------------------------------------------
// Lines and totals

/** One line as ordered: prices in halalas, VAT included. */
export interface InvoiceLineInput {
  nameAr: string;
  nameEn: string | null;
  /** The design it is made from, D-214 */
  design: string | null;
  rush: boolean;
  quantity: number;
  /** One piece, VAT included */
  unitPrice: number;
  /** What an offer took off the line, VAT included, and what it is called (decision 476); a line without one doesn't say it */
  discount?: Discount | null;
  /** quantity × unitPrice, less the discount */
  total: number;
}

export interface InvoiceLine extends InvoiceLineInput {
  /** One piece before VAT, to the halala (a tax invoice shows it) */
  unitNet: number;
  /** The line's VAT and its amount before VAT: vat + net = total */
  vat: number;
  net: number;
}

export interface InvoiceAmounts {
  lines: InvoiceLine[];
  /** Before VAT (the taxable amount) */
  net: number;
  vat: number;
  /** With VAT: what the customer pays */
  total: number;
}

/**
 * The invoice's amounts from its lines (rule 10): the VAT is the total × 15 / 115 to the halala,
 * shared over the lines in proportion to their totals so that the lines add up to it (largest
 * remainder, the earlier line first on a tie).
 */
export function invoiceAmounts(input: readonly InvoiceLineInput[]): InvoiceAmounts {
  const total = input.reduce((sum, l) => sum + l.total, 0);
  const vat = vatIncluded(total);
  const shares = input.map((l, i) => {
    if (total <= 0) return { i, vat: 0, rest: 0n };
    const exact = BigInt(l.total) * BigInt(vat);
    return { i, vat: Number(exact / BigInt(total)), rest: exact % BigInt(total) };
  });
  let left = vat - shares.reduce((sum, s) => sum + s.vat, 0);
  for (const s of [...shares].sort((a, b) => (a.rest === b.rest ? a.i - b.i : a.rest > b.rest ? -1 : 1))) {
    if (left <= 0) break;
    s.vat += 1;
    left -= 1;
  }
  const lines = input.map((l, i) => {
    const lineVat = shares[i]!.vat;
    return { ...l, unitNet: l.unitPrice - vatIncluded(l.unitPrice), vat: lineVat, net: l.total - lineVat };
  });
  return { lines, net: total - vat, vat, total };
}

// ---------------------------------------------------------------------------
// The QR code (Security Features Implementation Standards v1.2, section 4.1)

export interface QrFields {
  /** The seller's name as registered: the shop's Arabic name */
  sellerName: string;
  vatNumber: string;
  issuedAt: Date;
  /** Halalas, VAT included */
  total: number;
  vat: number;
}

/** SAR with two decimals, from halalas: 115000 → "1150.00". */
export function sar(halalas: number): string {
  const sign = halalas < 0 ? '-' : '';
  const n = Math.abs(halalas);
  return `${sign}${Math.trunc(n / 100)}.${String(n % 100).padStart(2, '0')}`;
}

/** ISO 8601 in UTC to the second, as the standard's example: 2022-02-21T12:13:57Z. */
export function qrTimestamp(at: Date): string {
  return at.toISOString().replace(/\.\d{3}Z$/, 'Z');
}

const TLV_MAX = 255;

/** A value's UTF-8 bytes, cut at a whole character so that its length fits in one byte. */
function fitted(value: string): Uint8Array {
  const encoder = new TextEncoder();
  let bytes = encoder.encode(value);
  if (bytes.length <= TLV_MAX) return bytes;
  let text = '';
  for (const char of value) {
    if (encoder.encode(text + char).length > TLV_MAX) break;
    text += char;
  }
  bytes = encoder.encode(text);
  return bytes;
}

function toBase64(bytes: Uint8Array): string {
  let binary = '';
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary);
}

/**
 * The QR code's text from the generation phase on (4 December 2021): tags 1 to 5 (seller's
 * name, seller's VAT number, time stamp, total with VAT, VAT total), each one byte of tag, one
 * byte of length and the value in UTF-8, the whole in base64. A credit note carries its own
 * amounts.
 */
export function zatcaQr(fields: QrFields): string {
  const values = [fields.sellerName, fields.vatNumber, qrTimestamp(fields.issuedAt), sar(fields.total), sar(fields.vat)].map(fitted);
  const bytes = new Uint8Array(values.reduce((sum, v) => sum + 2 + v.length, 0));
  let at = 0;
  values.forEach((value, i) => {
    bytes[at++] = i + 1;
    bytes[at++] = value.length;
    bytes.set(value, at);
    at += value.length;
  });
  return toBase64(bytes);
}

/** The QR code's text read back into its tags, for tests and checks: null if it is not TLV. */
export function readZatcaQr(text: string): Map<number, string> | null {
  let binary: string;
  try {
    binary = atob(text);
  } catch {
    return null;
  }
  const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
  const decoder = new TextDecoder('utf-8', { fatal: true });
  const tags = new Map<number, string>();
  let at = 0;
  while (at < bytes.length) {
    if (at + 2 > bytes.length) return null;
    const tag = bytes[at]!;
    const length = bytes[at + 1]!;
    if (at + 2 + length > bytes.length) return null;
    try {
      tags.set(tag, decoder.decode(bytes.subarray(at + 2, at + 2 + length)));
    } catch {
      return null;
    }
    at += 2 + length;
  }
  return tags;
}

// ---------------------------------------------------------------------------
// Archive files (Resolution Annex 1; XML Implementation Standard section 14)

const RIYADH_OFFSET_MS = 3 * 60 * 60 * 1000;
const pad = (n: number) => String(n).padStart(2, '0');

/** The issue date and time in Riyadh: "2026-12-20" and "14:05:09". */
export function riyadhStamp(at: Date): { date: string; time: string } {
  const local = new Date(at.getTime() + RIYADH_OFFSET_MS);
  return {
    date: `${local.getUTCFullYear()}-${pad(local.getUTCMonth() + 1)}-${pad(local.getUTCDate())}`,
    time: `${pad(local.getUTCHours())}:${pad(local.getUTCMinutes())}:${pad(local.getUTCSeconds())}`,
  };
}

/**
 * An exported document's file name: the seller's VAT number, the issue date without dashes, "T",
 * the issue time without colons, and the number with anything not a letter or a digit made a
 * dash: 300000000000003_20261220T140509_INV-12.pdf.
 */
export function archiveFileName(vatNumber: string, issuedAt: Date, irn: string, extension: string): string {
  const { date, time } = riyadhStamp(issuedAt);
  return `${vatNumber}_${date.replaceAll('-', '')}T${time.replaceAll(':', '')}_${irn.replace(/[^A-Za-z0-9]/g, '-')}.${extension}`;
}

// ---------------------------------------------------------------------------
// Credit notes

export const CREDIT_REASON_MAX = 200;

// ---------------------------------------------------------------------------
// The customer's receipt link (rule 11)

/** A receipt link works for 90 days; the shop can send a new one, which replaces it. */
export const RECEIPT_LINK_DAYS = 90;

export function receiptLinkExpiry(sentAt: Date): Date {
  return new Date(sentAt.getTime() + RECEIPT_LINK_DAYS * 86_400_000);
}

/**
 * A link sent before the handover (the confirmation's "follow it here") works until 90 days after
 * the end of the promised day, or after now when that day has passed; the handover sends a new one.
 */
export function orderLinkExpiry(now: Date, promisedOn: Day): Date {
  const promised = riyadhMoment(addDays(promisedOn, 1));
  return receiptLinkExpiry(promised.getTime() > now.getTime() ? promised : now);
}

export type ReceiptLinkState = 'open' | 'expired' | 'stopped';

export function receiptLinkState(link: { expiresAt: Date; revokedAt: Date | null }, now: Date): ReceiptLinkState {
  if (link.revokedAt) return 'stopped';
  return link.expiresAt.getTime() <= now.getTime() ? 'expired' : 'open';
}
