import 'server-only';
import type { Month } from '@/domain/calendar';
import type { Used, UsedAccount } from '@/domain/modules/books/used';
import type { TenantDb } from '../../tenant';
import { builtPort } from '../gate';

/** What the shop used up of what it had waiting (decisions 461 and 499), as the sections that count it say: on or off, what was cut was cut and what was sold was sold. */
export interface UsedUp {
  used: Map<Month, Used[]>;
  /** What can't be counted: centimetres cut from rolls without a price, and products sold whose cost nobody typed */
  unpriced: Map<Month, { cm: number; products: number }>;
  /** What the closes wrote of it, and took back */
  written: Used[];
}

export async function usedUp(tx: TenantDb): Promise<UsedUp> {
  const used = new Map<Month, Used[]>(), unpriced: UsedUp['unpriced'] = new Map(), of: UsedAccount[] = [];
  const add = (month: Month, lines: Used[], not: Partial<{ cm: number; products: number }>) => {
    used.set(month, [...(used.get(month) ?? []), ...lines.filter((u) => u.amount)]);
    if (not.cm || not.products) unpriced.set(month, { cm: 0, products: 0, ...unpriced.get(month), ...not });
  };
  const cloth = await builtPort('stock')?.usedByMonth?.(tx), goods = await builtPort('retail')?.goodsByMonth?.(tx);
  if (cloth) of.push('cloth');
  for (const [month, u] of cloth ?? []) add(month, [{ account: 'cloth', branchId: null, amount: u.cost }], { cm: u.unpricedCm });
  if (goods) of.push('goods', 'loss');
  for (const [month, rows] of goods ?? []) {
    add(month, rows.flatMap((g): Used[] => [{ account: 'goods', branchId: g.branchId, amount: g.cost }, { account: 'loss', branchId: g.branchId, amount: g.lost }]), { products: new Set(rows.flatMap((g) => g.unpriced)).size });
  }
  const written = await tx.booksLine.groupBy({ by: ['account', 'branchId'], where: { source: 'used', account: { in: of } }, _sum: { amount: true } });
  return { used, unpriced, written: written.map((w) => ({ account: w.account as UsedAccount, branchId: w.branchId, amount: w._sum.amount ?? 0 })) };
}
