import 'server-only';
import type { ShopWays } from '@/domain/modules/books/expense';
import { vatStatus } from '@/domain/shop';
import type { Viewer } from '../../permissions';
import { withTenant, type TenantDb } from '../../tenant';
import { moduleStates } from '../gate';
import { assertRunsBooks } from './access';

/** What of the shop the accounts depend on: whether it is registered for VAT, and which sections bring their own figures. */
export async function waysOf(tx: TenantDb, now: Date): Promise<ShopWays> {
  const shop = await tx.tenant.findFirstOrThrow({ select: { vatNumber: true, noVat: true } }), states = await moduleStates(tx, now);
  return { vat: vatStatus(shop) === 'registered', team: states.team.running, buy: states.buy.running, stock: states.stock.running, retail: states.retail.running };
}

/** The same, for a page to know what to show. */
export async function shopWays(viewer: Viewer, now: Date = new Date()): Promise<ShopWays> {
  assertRunsBooks(viewer);
  return withTenant(viewer.tenantId, (tx) => waysOf(tx, now));
}
