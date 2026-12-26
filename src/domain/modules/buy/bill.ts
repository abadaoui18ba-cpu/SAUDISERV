/**
 * A supplier's invoice or credit note as the owner types it from the paper (decision 436): its number,
 * its day, when it is to be paid, what it comes to and the VAT in it.
 */
import { parseRiyals } from '../../amounts';
import { addDays, daysBetween, isDay, type Day } from '../../calendar';
import { vatIncluded } from '../../order';
import { toLatinDigits } from '../../phone';
import { BACK_MAX_DAYS, BILL_NOTE_MAX, BILL_NUMBER_MAX, CREDIT_DAYS_MAX, type BillKind } from './account';
import { TOTAL_MAX } from './order';

export interface BillInput {
  number: string;
  day: string;
  /** Empty: by the supplier's own days */
  dueOn: string;
  /** With VAT */
  total: string;
  /** Empty: fifteen percent, when the supplier adds VAT */
  vat: string;
  note: string;
}

export interface BillData {
  number: string | null;
  day: Day;
  dueOn: Day;
  total: number;
  vat: number;
  note: string | null;
}

export type BillField = keyof BillInput;
/** future: after today; tooOld; beforeDay: due before the invoice; vatTooMuch: more than fifteen percent */
export type BillProblem = 'required' | 'invalid' | 'tooLong' | 'future' | 'tooOld' | 'beforeDay' | 'vatTooMuch';

/** Their number as it is kept: in capitals and with Latin digits, so that the same one typed twice is found. */
export function readBillNumber(typed: string): string | null {
  return toLatinDigits(typed).replace(/\s+/g, ' ').trim().toUpperCase() || null;
}

/** An invoice may round each of its lines: its VAT is up to a riyal more than fifteen percent of its total. */
const VAT_ROUNDING = 100;

/** `vat`: the supplier adds VAT to its prices, and then its invoice has a number. What is owed since before Khayt has neither. */
export function readBill(kind: BillKind, input: BillInput, supplier: { vat: boolean; creditDays: number }, today: Day): { data: BillData; problems: Partial<Record<BillField, BillProblem>> } {
  const problems: Partial<Record<BillField, BillProblem>> = {};
  const number = kind === 'opening' ? null : readBillNumber(input.number);
  if (number && number.length > BILL_NUMBER_MAX) problems.number = 'tooLong';
  if (!number && supplier.vat && kind !== 'opening') problems.number = 'required';
  const dated = isDay(input.day);
  const day = dated ? input.day : today;
  if (!dated) problems.day = input.day.trim() ? 'invalid' : 'required';
  else if (day > today) problems.day = 'future';
  else if (daysBetween(day, today) > BACK_MAX_DAYS) problems.day = 'tooOld';
  let dueOn = kind === 'credit' ? day : addDays(day, supplier.creditDays);
  if (kind !== 'credit' && input.dueOn.trim()) {
    if (!isDay(input.dueOn)) problems.dueOn = 'invalid';
    else if (input.dueOn < day) problems.dueOn = 'beforeDay';
    else if (daysBetween(day, input.dueOn) > CREDIT_DAYS_MAX) problems.dueOn = 'invalid';
    else dueOn = input.dueOn;
  }
  const total = parseRiyals(input.total);
  if (!input.total.trim()) problems.total = 'required';
  else if (!total || total > TOTAL_MAX) problems.total = 'invalid';
  let vat = 0;
  if (supplier.vat && kind !== 'opening' && total) {
    const most = vatIncluded(total);
    const typed = input.vat.trim() ? parseRiyals(input.vat) : most;
    if (typed === null) problems.vat = 'invalid';
    else if (typed > most + VAT_ROUNDING || typed >= total) problems.vat = 'vatTooMuch';
    else vat = typed;
  }
  const note = input.note.replace(/\s+/g, ' ').trim() || null;
  if (note && note.length > BILL_NOTE_MAX) problems.note = 'tooLong';
  return { problems, data: { number, day, dueOn, total: total ?? 0, vat, note } };
}

/** Where an invoice stands: nothing left to pay; past its day by so many days; due within a few; not yet. */
export type BillStanding = { state: 'paid' } | { state: 'late'; days: number } | { state: 'due'; days: number };

export function standingOfBill(bill: { dueOn: Day; open: number }, today: Day): BillStanding {
  if (!bill.open) return { state: 'paid' };
  const days = daysBetween(bill.dueOn, today);
  return days > 0 ? { state: 'late', days } : { state: 'due', days: Math.abs(days) };
}

/** Days before an invoice falls due that the owner is told of it. */
export const DUE_SOON_DAYS = 3;
