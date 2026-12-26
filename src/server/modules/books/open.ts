import 'server-only';
import { riyadhDay, type Day } from '@/domain/calendar';
import type { Viewer } from '../../permissions';
import { withTenant, type TenantDb } from '../../tenant';
import { catchUp, LONG_MS } from '../delivery';
import { assertModule } from '../gate';
import { assertRunsBooks } from './access';
import { syncBase } from './sync';

/**
 * Every page of the accounts opens this way: what the other sections said and nobody handed over yet is taken first,
 * then the base's own papers, so what the owner reads is never behind, whatever the worker is doing. The first time,
 * that is everything since the shop began: it is read before the page's own work, with the time it needs.
 */
export async function withBooks<T>(viewer: Viewer, now: Date, work: (tx: TenantDb, today: Day) => Promise<T>): Promise<T> {
  assertRunsBooks(viewer);
  await catchUp(viewer.tenantId, 'books', now);
  const sync = async (tx: TenantDb) => {
    await assertModule(tx, 'books', now);
    await syncBase(tx, now);
  };
  if (await withTenant(viewer.tenantId, async (tx) => !(await tx.booksLine.findFirst({ select: { id: true } })))) await withTenant(viewer.tenantId, sync, { timeout: LONG_MS });
  return withTenant(viewer.tenantId, async (tx) => {
    await sync(tx);
    return work(tx, riyadhDay(now));
  });
}
