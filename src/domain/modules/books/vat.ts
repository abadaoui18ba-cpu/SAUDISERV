/**
 * The VAT return (decision 463): a tailoring shop fills two boxes of it, the sales at 15% and the purchases at 15%.
 * Khayt works out the figures; the owner or the accountant files them on the authority's site.
 */
import { addDays, daysBetween, firstOf, lastOf, monthAfter, monthOf, quarterOf, type Day, type Quarter } from '../../calendar';

/** A quarter's return is filed, and paid, by the last day of the month after it. */
export const returnDue = (q: Quarter): Day => lastOf(monthAfter(monthOf(q.to)));

export interface VatFigures {
  sales: { net: number; vat: number };
  purchases: { net: number; vat: number };
  /** To pay the authority; less than nothing is the shop's to have back */
  due: number;
}

/** From the ledger: what the sales' lines and the purchases' lines add up to, with their signs. */
export function returnOf(out: { amount: number; base: number }, into: { amount: number; base: number }): VatFigures {
  const sales = { net: -out.base + 0, vat: -out.amount + 0 }, purchases = { net: into.base, vat: into.amount };
  return { sales, purchases, due: sales.vat - purchases.vat };
}

/** The quarter whose return waits: the last one over, until its day has passed; then the one that runs. */
export function quarterToFile(today: Day): Quarter {
  const last = quarterOf(today, 1);
  return today <= returnDue(last) ? last : quarterOf(today);
}

/** How long before its day the dashboard says so. */
export const RETURN_SOON_DAYS = 21;

export function returnSoon(today: Day): Quarter | null {
  const q = quarterOf(today, 1), left = daysBetween(today, returnDue(q));
  return left >= 0 && left <= RETURN_SOON_DAYS ? q : null;
}

/** "2026-4", as an address says it. */
export const quarterKey = (q: Quarter): string => `${q.year}-${q.n}`;
export function parseQuarter(text: string): Quarter | null {
  const m = /^(20\d\d)-([1-4])$/.exec(text);
  return m ? quarterOf(firstOf(`${m[1]}-${String(Number(m[2]) * 3).padStart(2, '0')}`)) : null;
}
/** How many quarters back a payment to the authority can be for. */
const PAYABLE = 8;
/** The quarters whose VAT can be paid: those that are over, the last one first. */
export const payableQuarters = (today: Day): string[] => Array.from({ length: PAYABLE }, (_, i) => quarterKey(quarterOf(today, i + 1)));

export const quarterBefore = (q: Quarter): Quarter => quarterOf(addDays(q.from, -1));
export const quarterAfter = (q: Quarter): Quarter => quarterOf(addDays(q.to, 1));
