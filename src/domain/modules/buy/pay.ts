/**
 * Money paid to a supplier, or given back by it (decision 437): how much, where from, and when. Cash from
 * a showroom's drawer leaves it now, and its next close counts it; any other money may have been paid
 * before today.
 */
import { parseRiyals } from '../../amounts';
import { daysBetween, isDay, type Day } from '../../calendar';
import { isPaymentMethod, type PaymentMethod } from '../../order';
import { BACK_MAX_DAYS, PAYMENT_NOTE_MAX } from './account';
import { TOTAL_MAX } from './order';

/** "drawer:<a showroom's id>"; or cash that wasn't in one, a transfer, the shop's card. */
export const drawerSource = (branchId: string): string => `drawer:${branchId}`;

export interface PayInput {
  amount: string;
  from: string;
  day: string;
  note: string;
  /** More than is owed: it is paid ahead */
  ahead: boolean;
}

export interface PayData {
  amount: number;
  method: PaymentMethod;
  branchId: string | null;
  day: Day;
  note: string | null;
}

export type PayField = 'amount' | 'from' | 'day' | 'note';
export type PayProblem = 'required' | 'invalid' | 'future' | 'tooOld' | 'tooLong';

export function readPay(input: Omit<PayInput, 'ahead'>, today: Day): { data: PayData; problems: Partial<Record<PayField, PayProblem>> } {
  const problems: Partial<Record<PayField, PayProblem>> = {};
  const amount = parseRiyals(input.amount);
  if (!input.amount.trim()) problems.amount = 'required';
  else if (!amount || amount > TOTAL_MAX) problems.amount = 'invalid';
  const branchId = input.from.startsWith('drawer:') ? input.from.slice('drawer:'.length) : null;
  const method = branchId ? 'cash' : input.from;
  if (!isPaymentMethod(method)) problems.from = 'required';
  let day = today;
  if (!branchId) {
    if (!isDay(input.day)) problems.day = 'required';
    else if (input.day > today) problems.day = 'future';
    else if (daysBetween(input.day, today) > BACK_MAX_DAYS) problems.day = 'tooOld';
    else day = input.day;
  }
  const note = input.note.replace(/\s+/g, ' ').trim() || null;
  if (note && note.length > PAYMENT_NOTE_MAX) problems.note = 'tooLong';
  return { problems, data: { amount: amount ?? 0, method: isPaymentMethod(method) ? method : 'cash', branchId, day, note } };
}
