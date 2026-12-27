/**
 * Money that changes places, or that is the owner's own (decision 465): cash taken to the bank, or from it; what the
 * owner took for themselves, or put in. None of it is a cost or a sale. And what the bank, or the cash outside the
 * drawers, really holds, as somebody looked: the difference is written, never guessed.
 */
import { daysBetween, isDay, type Day } from '../../calendar';
import type { Account, LedgerLine } from '../../ledger';
import { PAYOUT_BACK_DAYS, readAmount } from '../../payout';

export const MOVE_KINDS = ['deposit', 'withdraw', 'took', 'gave'] as const;
export type MoveKind = (typeof MOVE_KINDS)[number];

export function isMoveKind(value: unknown): value is MoveKind {
  return typeof value === 'string' && (MOVE_KINDS as readonly string[]).includes(value);
}

/** The bank; the cash outside the drawers; or a showroom's drawer: "drawer:<its id>". */
export type Box = { account: 'bank' | 'cash'; drawerId: string | null };

export function readBox(text: string): Box | null {
  if (text === 'bank') return { account: 'bank', drawerId: null };
  if (text === 'cash') return { account: 'cash', drawerId: null };
  return text.startsWith('drawer:') && text.length > 7 ? { account: 'cash', drawerId: text.slice(7) } : null;
}

export interface MoveInput {
  kind: string;
  amount: string;
  /** Where it left, or for what the owner put in, where it went */
  box: string;
  day: string;
}

export interface MoveData {
  kind: MoveKind;
  amount: number;
  box: Box;
  day: Day;
}

export type MoveField = 'kind' | 'amount' | 'box' | 'day';
export type MoveProblem = 'required' | 'invalid' | 'future' | 'tooOld' | 'gone';

export function readMove(input: MoveInput, today: Day): { data: MoveData; problems: Partial<Record<MoveField, MoveProblem>> } {
  const problems: Partial<Record<MoveField, MoveProblem>> = {};
  const kind = isMoveKind(input.kind) ? input.kind : null;
  if (!kind) problems.kind = 'required';
  const { amount, problem } = readAmount(input.amount);
  if (problem) problems.amount = problem;
  // Cash goes to the bank from where cash is, and comes from it to the cash outside the drawers.
  const box = kind === 'withdraw' ? ({ account: 'cash', drawerId: null } as const) : readBox(input.box);
  if (!box || (kind === 'deposit' && box.account === 'bank')) problems.box = 'required';
  let day = today;
  if (!box?.drawerId) {
    if (!isDay(input.day)) problems.day = 'required';
    else if (input.day > today) problems.day = 'future';
    else if (daysBetween(input.day, today) > PAYOUT_BACK_DAYS) problems.day = 'tooOld';
    else day = input.day;
  }
  return { problems, data: { kind: kind ?? 'deposit', amount, box: box ?? { account: 'cash', drawerId: null }, day } };
}

export function moveLines(m: Pick<MoveData, 'kind' | 'amount' | 'box'>): LedgerLine[] {
  const box = (amount: number): LedgerLine => ({ account: m.box.account, amount, branchId: m.box.drawerId });
  if (m.kind === 'deposit') return [{ account: 'bank', amount: m.amount }, box(-m.amount)];
  if (m.kind === 'withdraw') return [box(m.amount), { account: 'bank', amount: -m.amount }];
  if (m.kind === 'took') return [{ account: 'owner', amount: m.amount }, box(-m.amount)];
  return [box(m.amount), { account: 'owner', amount: -m.amount }];
}

/* ------------------------------------------------------------------ What a box really holds */

/** What the difference is: the owner's own money (always so the first time), the bank's and the cards' fees, or nobody knows. */
export const RIGHT_WHYS = ['owner', 'fees', 'unknown'] as const;
export type RightWhy = (typeof RIGHT_WHYS)[number];

export function isRightWhy(value: unknown): value is RightWhy {
  return typeof value === 'string' && (RIGHT_WHYS as readonly string[]).includes(value);
}

const WHY_ACCOUNT: Record<RightWhy, Account> = { owner: 'owner', fees: 'fees', unknown: 'till' };

export function rightLines(account: 'bank' | 'cash', known: number, holds: number, why: RightWhy): LedgerLine[] {
  return [{ account, amount: holds - known }, { account: WHY_ACCOUNT[why], amount: known - holds }];
}
