import 'server-only';
import type { TenantDb } from './tenant';

/** Holds the order's row until the transaction ends, so two people can't change it at once. */
export async function lockOrder(tx: TenantDb, id: string): Promise<void> {
  await tx.$queryRaw`SELECT id FROM orders WHERE id = ${id}::uuid FOR UPDATE`;
}
