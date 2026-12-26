/**
 * Money at the counter (brief section 5, rules 9 and 10): payments after the deposit, the
 * balance, handing an order over with its pickup code, what a customer still owes, and each
 * showroom's daily cash close.
 *
 * Prototype: pay, payfull, handover and closeday (app.js); the order's pay tab (drawer in
 * app.js); the finance view's open balances and cash close (views.js).
 */
import { riyadhDay, type Day } from './calendar';
import { isPaymentMethod, type PaymentMethod, type PieceStage } from './order';
import { toLatinDigits } from './phone';

// ---------------------------------------------------------------------------
// Payments

/**
 * Received when the order is taken, received later, given back (a negative amount), or a correction:
 * the opposite of a payment recorded wrongly (decision 348).
 */
export const PAYMENT_KINDS = ['deposit', 'payment', 'refund', 'correction'] as const;
export type PaymentKind = (typeof PAYMENT_KINDS)[number];

/** What is paid: payments less refunds. */
export function paidOf(payments: readonly { amount: number }[]): number {
  return payments.reduce((sum, p) => sum + p.amount, 0);
}

/** What is still to pay: the total less what was paid. A cancelled order costs nothing. */
export function balanceOf(total: number, paid: number, cancelled = false): number {
  return (cancelled ? 0 : total) - paid;
}

/** A payment is more than nothing and no more than the balance: the counter never takes more than is due. */
export function checkPayment(amount: number | null, balance: number): 'ok' | 'amount' | 'tooMuch' | 'nothingDue' {
  if (balance <= 0) return 'nothingDue';
  if (amount === null || !Number.isInteger(amount) || amount <= 0) return 'amount';
  return amount > balance ? 'tooMuch' : 'ok';
}

// ---------------------------------------------------------------------------
// A payment recorded wrongly (decision 348)

/** Why a payment is corrected. */
export const CORRECTION_REASON_MAX = 200;

export interface PaymentEntry {
  id: string;
  at: Date;
  kind: PaymentKind;
  method: PaymentMethod;
  amount: number;
  /** On a correction, the payment it takes back */
  correctsId: string | null;
}

/** Money received, once, on an order that isn't cancelled: a refund or a correction is never corrected, nor a payment twice. */
export function isCorrectable(payment: { kind: PaymentKind; corrected: boolean }, order: { cancelled: boolean }): boolean {
  return !order.cancelled && !payment.corrected && (payment.kind === 'deposit' || payment.kind === 'payment');
}

/**
 * Who may correct it: the owner, at any time; anyone else who takes payments, one they recorded
 * themselves, on the day they did and before the drawer was closed over it.
 */
export function mayCorrect(who: { owner: boolean; own: boolean }, payment: { day: Day; closed: boolean }, today: Day): boolean {
  return who.owner || (who.own && payment.day === today && !payment.closed);
}

/** The most that can have been received instead: what the order costs, less everything else paid. */
export function correctionLimit(total: number, paid: number, wrong: number): number {
  return Math.max(0, total - (paid - wrong));
}

/**
 * What was really received: another amount (0 when nothing was) or another method, and no more than
 * the order still costs without the wrong payment.
 */
export function checkCorrection(
  wrong: { amount: number; method: PaymentMethod },
  right: { amount: number | null; method: string },
  limit: number,
): 'ok' | 'amount' | 'method' | 'same' | 'tooMuch' {
  const { amount, method } = right;
  if (amount === null || !Number.isInteger(amount) || amount < 0) return 'amount';
  if (amount > 0 && !isPaymentMethod(method)) return 'method';
  if (amount === wrong.amount && method === wrong.method) return 'same';
  return amount > limit ? 'tooMuch' : 'ok';
}

/**
 * The payments as the customer made them, for their receipt: one recorded wrongly and the entry that
 * takes it back are left out, and what was recorded in its place keeps the day the money came in.
 */
export function receivedPayments<P extends PaymentEntry>(payments: readonly P[]): P[] {
  const byId = new Map(payments.map((p) => [p.id, p]));
  const corrected = new Set(payments.flatMap((p) => (p.correctsId ? [p.correctsId] : [])));
  const cameIn = new Map<string, Date>();
  const dayOf = (p: P): Date => cameIn.get(p.id) ?? p.at;
  for (const c of payments) {
    const wrong = c.correctsId ? byId.get(c.correctsId) : undefined;
    // Recorded in the same moment as the correction, and of the same kind as the payment it replaces.
    const right = wrong && payments.find((p) => p.kind === wrong.kind && p.at.getTime() === c.at.getTime());
    if (wrong && right) cameIn.set(right.id, dayOf(wrong));
  }
  return payments.filter((p) => p.kind !== 'correction' && !corrected.has(p.id)).map((p) => ({ ...p, at: dayOf(p) }));
}

// ---------------------------------------------------------------------------
// Handover (rule 9)

/** An order is handed over as a whole, once every piece is ready; never once cancelled. */
export function canHandOver(order: { cancelled: boolean; items: readonly PieceStage[] }): boolean {
  return !order.cancelled && order.items.length > 0 && order.items.every((p) => p.stage === 'ready');
}

/** The pickup code as the customer gives it: its four digits, in Latin or Arabic digits, spaces ignored. */
export function pickupCodeMatches(typed: string, code: string): boolean {
  const digits = toLatinDigits(typed).replace(/\s+/g, '');
  return /^\d{4}$/.test(digits) && digits === code;
}

export type Settlement = { ok: true; paid: number; owed: number } | { ok: false; reason: 'amount' | 'tooMuch' | 'owe' };

/**
 * Settling the balance when the order is handed over (rule 9, decision 1): what is paid now, at
 * most the balance; whatever is left is owed by the customer, which the counter has to say in
 * so many words, since it is recorded with their name.
 */
export function settle(balance: number, paidNow: number | null, owe: boolean): Settlement {
  const due = Math.max(0, balance);
  const paid = paidNow ?? 0;
  if (!Number.isInteger(paid) || paid < 0) return { ok: false, reason: 'amount' };
  if (paid > due) return { ok: false, reason: 'tooMuch' };
  if (paid < due && !owe) return { ok: false, reason: 'owe' };
  return { ok: true, paid, owed: due - paid };
}

/** The customer has the order and still owes part of it. */
export function isOwed(order: { delivered: boolean; balance: number }): boolean {
  return order.delivered && order.balance > 0;
}

// ---------------------------------------------------------------------------
// Cash close (the prototype's "Cash close")

export interface DrawerPayment {
  id?: string;
  method: PaymentMethod;
  /** Halalas; negative for a refund and for a correction */
  amount: number;
  /** On a correction, the payment it takes back */
  correctsId?: string | null;
}

/** Cash that left the drawer for something other than an order, such as a supplier paid from it (decision 441). */
export interface DrawerMovement {
  id: string;
  /** Halalas; negative out of the drawer */
  amount: number;
  /** The movement it takes back */
  correctsId: string | null;
}

export interface DrawerTotals {
  /** Cash taken */
  cashIn: number;
  /** Cash given back, as a positive amount */
  cashOut: number;
  /** Cash paid out of the drawer for the shop's own purchases, as a positive amount */
  paidOut: number;
  /** Paid by mada card, less refunds to a card */
  mada: number;
  /** Paid by bank transfer, less refunds by transfer */
  bank: number;
}

/**
 * The payments since the drawer was last closed, by method (the prototype's "Today by method"), and what
 * else left it. A payment corrected before the drawer is closed was never cash in or out; one that an
 * earlier close counted comes off this one, and so does cash paid out: put back, it is cash in.
 */
export function drawerTotals(payments: readonly DrawerPayment[], moves: readonly DrawerMovement[] = []): DrawerTotals {
  const totals: DrawerTotals = { cashIn: 0, cashOut: 0, paidOut: 0, mada: 0, bank: 0 };
  const here = new Set(payments.map((p) => p.id));
  for (const p of payments) {
    if (p.method === 'cash') {
      if (p.amount >= 0 || (p.correctsId && here.has(p.correctsId))) totals.cashIn += p.amount;
      else totals.cashOut -= p.amount;
    } else if (p.method === 'mada') totals.mada += p.amount;
    else totals.bank += p.amount;
  }
  const moved = new Set(moves.map((m) => m.id));
  for (const m of moves) {
    if (m.amount < 0 || (m.correctsId && moved.has(m.correctsId))) totals.paidOut -= m.amount;
    else totals.cashIn += m.amount;
  }
  return totals;
}

/** The cash that should be in the drawer: what was left in it at the last close, plus cash in, less cash out. */
export function expectedCash(openingFloat: number, totals: Pick<DrawerTotals, 'cashIn' | 'cashOut' | 'paidOut'>): number {
  return openingFloat + totals.cashIn - totals.cashOut - totals.paidOut;
}

/** The hour (in Riyadh) a drawer's new day starts: a shop that works past midnight is still closing the evening before. */
const DRAWER_DAY_STARTS = 5;

/** The day a drawer is closed for, and a payment counts in, at a moment (decision 353). */
export function drawerDay(at: Date): Day {
  return riyadhDay(new Date(at.getTime() - DRAWER_DAY_STARTS * 3_600_000));
}

/** A showroom closes its drawer once a day; what is paid after that goes into the next close. */
export function closedOn(lastClose: { day: Day } | null, today: Day): boolean {
  return lastClose !== null && lastClose.day >= today;
}

/** Why the count differs from what was expected. */
export const CLOSE_REASON_MAX = 200;

export type CloseField = 'opening' | 'counted' | 'kept' | 'reason';
export type CloseProblem = 'amount' | 'keptTooMuch' | 'required';
export type CloseCheck =
  | { ok: true; opening: number; expected: number; difference: number; kept: number }
  | { ok: false; problems: Partial<Record<CloseField, CloseProblem>> };

const isAmount = (n: number) => Number.isInteger(n) && n >= 0;

/**
 * Counting the drawer and closing the day: the cash counted, what stays in the drawer for
 * tomorrow's change (none when nothing is said, and no more than was counted), and a reason
 * whenever the count differs from what was expected. The difference is kept with the name of
 * whoever closed.
 *
 * `opening` is the float the drawer started with: what the last close left in it, or, at a
 * showroom's first close, what the counter says was there (none when nothing is said). `cash` is
 * the cash the payments since brought in, less what was given back.
 */
export function checkClose(input: { opening: number | null; cash: number; counted: number | null; kept: number | null; reason: string | null }): CloseCheck {
  const problems: Partial<Record<CloseField, CloseProblem>> = {};
  const { counted } = input;
  const opening = input.opening ?? 0;
  const kept = input.kept ?? 0;
  if (!isAmount(opening)) problems.opening = 'amount';
  if (counted === null || !isAmount(counted)) problems.counted = 'amount';
  if (!isAmount(kept)) problems.kept = 'amount';
  else if (counted !== null && !problems.counted && kept > counted) problems.kept = 'keptTooMuch';
  const expected = opening + input.cash;
  if (!problems.opening && !problems.counted && counted !== expected && !input.reason?.trim()) problems.reason = 'required';
  if (Object.keys(problems).length || counted === null) return { ok: false, problems };
  return { ok: true, opening, expected, difference: counted - expected, kept };
}
