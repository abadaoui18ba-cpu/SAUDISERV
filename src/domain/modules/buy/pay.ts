/**
 * Money paid to a supplier, or given back by it (decision 437): how much, where from, and when. Cash from
 * a showroom's drawer leaves it now, and its next close counts it; any other money may have been paid
 * before today.
 */
import type { Day } from '../../calendar';
import type { PaymentMethod } from '../../order';
import { readAmount, readSource } from '../../payout';
import { PAYMENT_NOTE_MAX } from './account';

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
  const { amount, problem } = readAmount(input.amount), source = readSource(input.from, input.day, today);
  const problems: Partial<Record<PayField, PayProblem>> = { ...(problem && { amount: problem }), ...source.problems };
  const note = input.note.replace(/\s+/g, ' ').trim() || null;
  if (note && note.length > PAYMENT_NOTE_MAX) problems.note = 'tooLong';
  return { problems, data: { amount, ...source.data, note } };
}
