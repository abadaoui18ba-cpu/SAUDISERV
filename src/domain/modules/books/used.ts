/**
 * What a shop had waiting and used up (decisions 461 and 499): the cloth cut in a month, what the products sold in it
 * cost, and those that were lost. It is worked out while the month is open, and written in one entry when it is
 * closed; what is learned of a closed month after that counts in the first that is open.
 */
import type { Month } from '../../calendar';
import type { Account, LedgerLine } from '../../ledger';

export const USED = ['cloth', 'goods', 'loss'] as const satisfies readonly Account[];
export type UsedAccount = (typeof USED)[number];

export interface Used {
  account: UsedAccount;
  /** The showroom that sold it, or whose shelf it was on; the cloth is nobody's own */
  branchId: string | null;
  amount: number;
}

/** What isn't written yet, by the month it counts in. `first`: the first that is open, once one is closed: it takes what was used before it, less what the closes wrote. */
export function notWritten(used: ReadonlyMap<Month, readonly Used[]>, written: readonly Used[], first: Month | null): Map<Month, Used[]> {
  const months = new Map<Month, Map<string, Used>>();
  const add = (month: Month, u: Used, sign: 1 | -1 = 1) => {
    const lines = months.get(month) ?? new Map<string, Used>(), key = `${u.account}|${u.branchId ?? ''}`;
    lines.set(key, { ...u, amount: (lines.get(key)?.amount ?? 0) + sign * u.amount });
    months.set(month, lines);
  };
  for (const [month, lines] of used) for (const u of lines) add(first && month < first ? first : month, u);
  if (first) for (const u of written) add(first, u, -1);
  return new Map([...months].flatMap(([month, lines]) => { const left = [...lines.values()].filter((u) => u.amount !== 0); return left.length ? [[month, left] as const] : []; }));
}

/** What one of them comes to in a month; all three without a name, and only a showroom's own with its id. */
export function usedSum(lines: readonly Used[] | undefined, account?: UsedAccount, branchId?: string): number {
  return (lines ?? []).filter((u) => (!account || u.account === account) && (!branchId || u.branchId === branchId)).reduce((sum, u) => sum + u.amount, 0);
}

/** Closed, it leaves what the shop had waiting: one entry. */
export function usedLines(lines: readonly Used[]): LedgerLine[] {
  return lines.length ? [...lines, { account: 'stock', amount: -usedSum(lines) }] : [];
}
