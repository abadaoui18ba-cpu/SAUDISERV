/**
 * A sale at the counter, and what comes back of one (decisions 491 to 495). The amounts are worked out by the
 * same functions in the form and on the server; the server's are the ones that count.
 */
import type { PaymentMethod } from '../../order';
import { amountOf, SOLD_MAX, type GoodsUnit } from './item';

/** The most things in one sale. */
export const SALE_LINES_MAX = 40;
/** The most a sale may come to, as an order (halalas). */
export const SALE_MAX = 1_000_000_000;

/** What a sale's page sends: the sizes chosen, with how many pieces or centimetres of each. */
export interface BasketLine {
  s: string;
  q: number;
}

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

/** What was put in the basket, one line for each size; null when it isn't a basket. */
export function readBasket(json: string): BasketLine[] | null {
  let typed: unknown;
  try {
    typed = JSON.parse(json);
  } catch {
    return null;
  }
  if (!Array.isArray(typed) || typed.length > 2 * SALE_LINES_MAX) return null;
  const sums = new Map<string, number>();
  for (const line of typed as unknown[]) {
    const { s, q } = (line ?? {}) as Record<string, unknown>;
    if (typeof s !== 'string' || !UUID.test(s) || typeof q !== 'number' || !Number.isInteger(q) || q < 1 || q > SOLD_MAX.metre) return null;
    sums.set(s, (sums.get(s) ?? 0) + q);
  }
  return sums.size <= SALE_LINES_MAX ? [...sums].map(([s, q]) => ({ s, q })) : null;
}

/** A line of a sale as an order keeps it: what is sold by the metre is one thing, at the price of its metres. */
export function lineOf(price: number, quantity: number, unit: GoodsUnit): { quantity: number; unitPrice: number; total: number } {
  const total = amountOf(price, quantity, unit);
  return unit === 'piece' ? { quantity, unitPrice: price, total } : { quantity: 1, unitPrice: total, total };
}

/** An amount off the whole sale, shared over its lines by what each comes to: whole halalas that add up to it, and never more than a line. */
export function spread(discount: number, totals: readonly number[]): number[] {
  const all = totals.reduce((a, b) => a + b, 0);
  if (discount <= 0 || all <= 0) return totals.map(() => 0);
  const off = Math.min(discount, all);
  const exact = totals.map((t) => (t * off) / all);
  const cuts = exact.map(Math.floor);
  let rest = off - cuts.reduce((a, b) => a + b, 0);
  // The halalas left over go to the largest remainders, the first of equals.
  const turn = exact.map((e, i) => ({ i, part: e - Math.floor(e) })).sort((a, b) => b.part - a.part || a.i - b.i);
  for (const { i } of turn) {
    const cut = cuts[i] ?? 0;
    if (rest > 0 && cut < (totals[i] ?? 0)) {
      cuts[i] = cut + 1;
      rest -= 1;
    }
  }
  return cuts;
}

/** What of a line stays with the customer when `back` of its pieces come back: at its own price, with its share of what was taken off. */
export function keptLine(line: { quantity: number; unitPrice: number; discount: number }, back: number): { quantity: number; discount: number; total: number } {
  const quantity = Math.max(0, line.quantity - back);
  const discount = quantity ? Math.round((line.discount * quantity) / line.quantity) : 0;
  return { quantity, discount, total: line.unitPrice * quantity - discount };
}

export interface Paid {
  method: PaymentMethod;
  amount: number;
}

export interface Settled {
  /** What was paid for the first sale and stays for the second, in the way it was paid */
  carried: Paid[];
  /** What is given back to the customer, or what they still pay: one of the two, or neither */
  back: number;
  due: number;
  /** How what is given back was paid; null when nothing is */
  backBy: PaymentMethod | null;
}

/** The money of a sale taken back, when what stays and what is taken instead come to `total`: what was paid the first is carried over first. */
export function settle(paid: readonly Paid[], total: number): Settled {
  const carried: Paid[] = [];
  let left = total;
  let backBy: PaymentMethod | null = null;
  let back = 0;
  for (const { method, amount } of paid) {
    if (amount <= 0) continue;
    const stays = Math.min(amount, left);
    if (stays > 0) carried.push({ method, amount: stays });
    left -= stays;
    if (amount > stays) {
      back += amount - stays;
      backBy ??= method;
    }
  }
  return { carried, back, due: left, backBy };
}

/** Payments and what was put right of them, by the way they were made; what comes to nothing isn't there. */
export function byMethod(payments: readonly Paid[]): Paid[] {
  const sums = new Map<PaymentMethod, number>();
  for (const { method, amount } of payments) sums.set(method, (sums.get(method) ?? 0) + amount);
  return [...sums].filter(([, amount]) => amount > 0).map(([method, amount]) => ({ method, amount }));
}

/** Why something is written off. "returned": to who sold it; "mistake": it never came. Neither is a loss. */
export const OFF_REASONS = ['damaged', 'gift', 'own', 'returned', 'mistake'] as const;
export type OffReason = (typeof OFF_REASONS)[number];

export function isOffReason(value: unknown): value is OffReason {
  return typeof value === 'string' && (OFF_REASONS as readonly string[]).includes(value);
}
