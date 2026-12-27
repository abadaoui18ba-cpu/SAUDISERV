import 'server-only';
import type { Prisma } from '@/generated/prisma/client';
import type { AdminAction } from '@/domain/admin';
import type { Admin } from '../admins';
import { uuidv7 } from '../ids';

/** A transaction that can write a row with SQL: the shop's own (withTenant) or the whole database's. */
type Writer = { $executeRaw: Prisma.TransactionClient['$executeRaw'] };

/**
 * Adds to Khayt's own record of what its team did in the console (decision 285), in the
 * transaction of the change itself: both are saved, or neither. Append-only for the app's role
 * (scripts/db-setup.ts). Written with SQL so that it fits a shop's transaction too, where the
 * scoped client refuses tables that aren't the shop's.
 */
export async function recordAdmin(
  tx: Writer,
  admin: Admin,
  what: AdminAction,
  about: { shopId?: string | null; userId?: string | null; details?: Prisma.InputJsonObject } = {},
): Promise<void> {
  const details = about.details ? JSON.stringify(about.details) : null;
  await tx.$executeRaw`
    INSERT INTO admin_events (id, admin_id, action, shop_id, user_id, details)
    VALUES (${uuidv7()}::uuid, ${admin.userId}::uuid, ${what}, ${about.shopId ?? null}::uuid, ${about.userId ?? null}::uuid, ${details}::jsonb)`;
}
