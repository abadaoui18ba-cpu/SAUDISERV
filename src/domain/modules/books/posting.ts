/**
 * How the ledger is written (decision 460). A line, once written, is never changed or deleted. When a paper
 * changes, what is written is the difference between what it means now and what the ledger already says of it:
 * told twice, it counts once; taken out, it is taken back. A closed month stays as it was: what is learned about
 * it later is written on the day it was learned.
 */
import { monthOf, type Day, type Month } from '../../calendar';
import type { Account, LedgerLine } from '../../ledger';

export interface Written {
  account: Account;
  branchId: string | null;
  amount: number;
  base: number;
}

const keyOf = (l: { account: Account; branchId?: string | null }) => `${l.account}|${l.branchId ?? ''}`;

/** The lines that make the ledger say `want` where it says `have`. */
export function difference(want: readonly LedgerLine[], have: readonly Written[]): Written[] {
  const sums = new Map<string, Written>();
  const add = (l: LedgerLine | Written, sign: 1 | -1) => {
    const sum = sums.get(keyOf(l)) ?? { account: l.account, branchId: l.branchId ?? null, amount: 0, base: 0 };
    sum.amount += sign * l.amount;
    sum.base += sign * (l.base ?? 0);
    sums.set(keyOf(l), sum);
  };
  for (const l of want) add(l, 1);
  for (const l of have) add(l, -1);
  return [...sums.values()].filter((l) => l.amount !== 0 || l.base !== 0);
}

/** The day it is written on: its own, unless that month is closed. `closed`: the last month closed, with all before it. */
export function writtenOn(day: Day, closed: Month | null, today: Day): Day {
  return closed !== null && monthOf(day) <= closed ? today : day;
}
