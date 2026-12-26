import 'server-only';
import { riyadhDay, type Day } from '@/domain/calendar';
import type { Viewer } from '../../permissions';
import { withTenant, type TenantDb } from '../../tenant';
import { catchUp } from '../delivery';
import { assertModule } from '../gate';
import { assertRunsBooks } from './access';
import { syncBase } from './sync';

/**
 * Every page of the accounts opens this way: what the other sections said and nobody handed over yet is taken first,
 * then the base's own papers, so what the owner reads is never behind, whatever the worker is doing.
 */
export async function withBooks<T>(viewer: Viewer, now: Date, work: (tx: TenantDb, today: Day) => Promise<T>): Promise<T> {
  assertRunsBooks(viewer);
  await catchUp(viewer.tenantId, 'books', now);
  return withTenant(viewer.tenantId, async (tx) => {
    await assertModule(tx, 'books', now);
    await syncBase(tx, now);
    return work(tx, riyadhDay(now));
  });
}
