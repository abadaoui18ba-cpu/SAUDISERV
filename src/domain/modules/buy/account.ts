/**
 * What the shop owes a supplier (decisions 436 and 437): its invoices, its credit notes, and what it was
 * paid. Nothing of it is stored: what is left of each invoice follows from these rows.
 */
import { daysBetween, type Day } from '../../calendar';

/** An invoice; a credit note; what the shop owed before Khayt. */
export const BILL_KINDS = ['invoice', 'credit', 'opening'] as const;
export type BillKind = (typeof BILL_KINDS)[number];

export const BILL_NUMBER_MAX = 40;
export const BILL_NOTE_MAX = 200;
export const PAYMENT_NOTE_MAX = 120;
/** Days back that an invoice or a payment may be dated. */
export const BACK_MAX_DAYS = 730;
export const CREDIT_DAYS_MAX = 365;

export interface AccountBill {
  id: string;
  kind: BillKind;
  day: Day;
  dueOn: Day;
  /** With VAT */
  total: number;
  /** For a credit note, the invoice it lowers */
  creditsId: string | null;
  /** Of two of the same day, the one recorded first */
  at: Date;
}

export interface AccountPayment {
  id: string;
  /** The invoice it was paid for, when it was for one */
  billId: string | null;
  /** More than nothing paid; less than nothing given back, or taken back */
  amount: number;
  on: Day;
  at: Date;
}

export interface Account {
  /** What is still to pay of each invoice */
  open: Map<string, number>;
  /** What the shop owes in all */
  owed: number;
  /** What it paid ahead, or was given back in credit, and hasn't used yet */
  ahead: number;
}

const byTurn = (a: AccountBill, b: AccountBill): number => a.dueOn.localeCompare(b.dueOn) || a.day.localeCompare(b.day) || a.at.getTime() - b.at.getTime();

/**
 * What a payment or a credit note names it for goes to that invoice; everything else, and what one was paid
 * too much, to the invoices in the order they fall due.
 */
export function accountOf(bills: readonly AccountBill[], payments: readonly AccountPayment[]): Account {
  const invoices = bills.filter((b) => b.kind !== 'credit').sort(byTurn);
  const open = new Map(invoices.map((b) => [b.id, b.total]));
  let pool = 0;
  const give = (id: string | null, amount: number) => {
    const due = id === null ? undefined : open.get(id);
    if (id === null || due === undefined) pool += amount;
    else open.set(id, due - amount);
  };
  for (const b of bills) if (b.kind === 'credit') give(b.creditsId, b.total);
  for (const p of payments) give(p.billId, p.amount);
  // Nothing is owed less than nothing of: what one was given too much goes to the others.
  for (const [id, due] of open) {
    if (due >= 0) continue;
    pool -= due;
    open.set(id, 0);
  }
  for (const b of invoices) {
    if (pool <= 0) break;
    const due = open.get(b.id) ?? 0;
    const part = Math.min(due, pool);
    open.set(b.id, due - part);
    pool -= part;
  }
  // Money the supplier gave back with no credit note for it: the invoices ask for it again, the last first.
  for (const b of [...invoices].reverse()) {
    if (pool >= 0) break;
    const due = open.get(b.id) ?? 0;
    const part = Math.min(Math.max(0, b.total - due), -pool);
    open.set(b.id, due + part);
    pool += part;
  }
  const sum = [...open.values()].reduce((a, b) => a + b, 0);
  return { open, owed: sum + Math.max(0, -pool), ahead: Math.max(0, pool) };
}

export interface Due {
  notYet: number;
  /** Late by up to thirty days, and by more */
  late: number;
  veryLate: number;
}

export const LATE_DAYS = 30;

/** What is owed, by how late it is. */
export function dueOf(bills: readonly { dueOn: Day; open: number }[], today: Day): Due {
  const due: Due = { notYet: 0, late: 0, veryLate: 0 };
  for (const b of bills) {
    const late = daysBetween(b.dueOn, today);
    if (late <= 0) due.notYet += b.open;
    else if (late <= LATE_DAYS) due.late += b.open;
    else due.veryLate += b.open;
  }
  return due;
}

export type StatementKind = BillKind | 'paid' | 'gaveBack';
export interface StatementRow {
  id: string;
  kind: StatementKind;
  day: Day;
  /** What it added to what the shop owes; less than nothing when it took off it */
  amount: number;
  /** What the shop owed after it; less than nothing when it had paid ahead */
  balance: number;
}

/** The account line by line, the oldest first, with what was owed after each. */
export function statementOf(bills: readonly AccountBill[], payments: readonly AccountPayment[]): StatementRow[] {
  const rows = [
    ...bills.map((b) => ({ id: b.id, kind: b.kind as StatementKind, day: b.day, at: b.at, amount: b.kind === 'credit' ? -b.total : b.total })),
    ...payments.map((p) => ({ id: p.id, kind: (p.amount > 0 ? 'paid' : 'gaveBack') as StatementKind, day: p.on, at: p.at, amount: -p.amount })),
  ].sort((a, b) => a.day.localeCompare(b.day) || a.at.getTime() - b.at.getTime());
  let balance = 0;
  return rows.map(({ id, kind, day, amount }) => {
    balance += amount;
    return { id, kind, day, amount, balance };
  });
}

/** A payment is more than nothing; more than is owed only when it is said to be paid ahead. */
export function checkPay(amount: number | null, owed: number, ahead: boolean): 'ok' | 'amount' | 'tooMuch' {
  if (amount === null || !Number.isInteger(amount) || amount <= 0) return 'amount';
  return amount > owed && !ahead ? 'tooMuch' : 'ok';
}

/* ------------------------------------------------------------------ VAT on purchases */

export interface PurchasesVat {
  /** What was bought with VAT, before it; and the VAT the shop paid on it */
  net: number;
  vat: number;
}

/**
 * The VAT a shop paid its suppliers (box 7 of its VAT return, "standard-rated domestic purchases"): the
 * invoices with VAT, less the credit notes. One without VAT isn't in that box.
 */
export function purchasesVat(bills: readonly { kind: BillKind; total: number; vat: number }[]): PurchasesVat {
  return bills.reduce(
    (sum, b) => {
      const sign = b.kind === 'credit' ? -1 : 1;
      return b.vat && b.kind !== 'opening' ? { net: sum.net + sign * (b.total - b.vat), vat: sum.vat + sign * b.vat } : sum;
    },
    { net: 0, vat: 0 },
  );
}
