import 'server-only';
import type { LineKind } from '@/domain/modules/buy/order';
import type { TenantDb } from '../../tenant';
import { portOf } from '../gate';
import type { ModulePort, StockGood } from '../registry';

/**
 * What the shop keeps count of, by the id a purchase order's line has: the stock's cloths and supplies, and its
 * products by their sizes. A section that isn't on has no list: what is ordered of it is only a name.
 */
export interface Lists {
  stock: ModulePort | null;
  retail: ModulePort | null;
  all: StockGood[];
  of: ReadonlyMap<string, StockGood>;
}

export async function listsOf(tx: TenantDb, now: Date = new Date()): Promise<Lists> {
  const stock = await portOf(tx, 'stock', now), retail = await portOf(tx, 'retail', now);
  const all = [...((await stock?.goods?.(tx)) ?? []), ...((await retail?.goods?.(tx)) ?? [])];
  return { stock, retail, all, of: new Map(all.map((g) => [g.id, g])) };
}

/** Whether what comes of such a line goes somewhere that counts it: the stock, or a branch's shelf. */
export function isKept(lists: Pick<Lists, 'stock' | 'retail'>, kind: LineKind): boolean {
  return kind === 'goods' ? lists.retail !== null : kind !== 'other' && lists.stock !== null;
}
