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

/**
 * What is written now, and on which days, so that the ledger says of a paper what it means now: `want` with its day, or
 * nothing when it was taken out. A paper counts on its own day: one whose day was put right leaves the old one and
 * goes to the new, and one taken out leaves the day it was on. A closed month stays as it was (`closed`: the last one,
 * with all before it): what is learned of it later is written today. Told twice, nothing more is written.
 */
export function corrections(want: { day: Day; lines: readonly LedgerLine[] } | null, have: readonly (Written & { day: Day })[], closed: Month | null, today: Day): { day: Day; lines: Written[] }[] {
  const shut = (day: Day) => closed !== null && monthOf(day) <= closed;
  const kept = have.filter((l) => shut(l.day)), open = new Map<Day, Written[]>();
  for (const l of have) if (!shut(l.day)) open.set(l.day, [...(open.get(l.day) ?? []), l]);
  const back = [...open].filter(([day]) => day !== want?.day).map(([day, lines]) => ({ day, lines: difference([], lines) }));
  const days =
    want?.lines.length && !shut(want.day)
      ? [...back, { day: want.day, lines: difference(want.lines, [...kept, ...(open.get(want.day) ?? [])]) }]
      : !want?.lines.length && !difference([], kept).length
        ? [...open].map(([day, lines]) => ({ day, lines: difference([], lines) }))
        : [{ day: today, lines: difference(want?.lines ?? [], have) }];
  return days.filter((d) => d.lines.length);
}
