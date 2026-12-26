/**
 * Money that leaves the shop, or comes back to it, for something other than an order (decisions 437 and 441): how
 * much, where from, and when. Cash from a showroom's drawer leaves it now, and its next close counts it; any
 * other money may have moved before today.
 */
import { parseRiyals } from './amounts';
import { daysBetween, isDay, type Day } from './calendar';
import { isPaymentMethod, type PaymentMethod } from './order';

/** The most one amount may be: ten million riyals. */
export const PAYOUT_MAX = 1_000_000_000;
/** How long ago it can have been, when it is recorded late. */
export const PAYOUT_BACK_DAYS = 730;

/** "drawer:<a showroom's id>"; or cash that wasn't in one, a transfer, the shop's card. */
export const drawerSource = (branchId: string): string => `drawer:${branchId}`;

export interface SourceData {
  method: PaymentMethod;
  /** The showroom whose drawer it is */
  branchId: string | null;
  day: Day;
}

export type SourceProblems = { from?: 'required'; day?: 'required' | 'future' | 'tooOld' };

export function readSource(from: string, typedDay: string, today: Day): { data: SourceData; problems: SourceProblems } {
  const problems: SourceProblems = {};
  const branchId = from.startsWith('drawer:') ? from.slice('drawer:'.length) : null;
  const method = branchId ? 'cash' : from;
  if (!isPaymentMethod(method)) problems.from = 'required';
  let day = today;
  if (!branchId) {
    if (!isDay(typedDay)) problems.day = 'required';
    else if (typedDay > today) problems.day = 'future';
    else if (daysBetween(typedDay, today) > PAYOUT_BACK_DAYS) problems.day = 'tooOld';
    else day = typedDay;
  }
  return { problems, data: { method: isPaymentMethod(method) ? method : 'cash', branchId, day } };
}

export function readAmount(typed: string, max = PAYOUT_MAX): { amount: number; problem?: 'required' | 'invalid' } {
  const amount = parseRiyals(typed);
  if (!typed.trim()) return { amount: 0, problem: 'required' };
  return !amount || amount < 0 || amount > max ? { amount: 0, problem: 'invalid' } : { amount };
}
