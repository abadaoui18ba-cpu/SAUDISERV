import 'server-only';
import type { TenantDb } from '../../tenant';
import { portOf } from '../gate';
import type { GoodsComing } from '../registry';

/* What purchasing says of the stock's goods (decision 440). A shop without that section hears nothing of it. */

/** What is on its way of each cloth and supply, by its id, the soonest first. */
export async function onTheWay(tx: TenantDb, now: Date): Promise<Map<string, GoodsComing[]>> {
  return (await (await portOf(tx, 'buy', now))?.onTheWay?.(tx)) ?? new Map<string, GoodsComing[]>();
}

/** A roll's purchase order, and whose it was. */
export interface CameWith {
  number: number;
  supplierAr: string;
  supplierEn: string | null;
}

export async function cameWith(tx: TenantDb, roll: number, now: Date): Promise<CameWith | null> {
  return (await (await portOf(tx, 'buy', now))?.cameWith?.(tx, [roll]))?.get(roll) ?? null;
}
