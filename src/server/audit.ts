import 'server-only';
import type { Prisma } from '@/generated/prisma/client';
import type { TenantDb } from './tenant';

export interface AuditEntry {
  /** Staff member who did it; null for the system or a customer link. */
  actorId: string | null;
  /** What happened, e.g. "price.change", "measurement.create", "design.approve". */
  action: string;
  entity: string;
  entityId?: string | null;
  before?: Prisma.InputJsonValue;
  after?: Prisma.InputJsonValue;
}

/** Appends to the shop's audit log. The app's database role cannot change or delete entries. */
export async function audit(tx: TenantDb, entry: AuditEntry): Promise<void> {
  await tx.auditLog.create({
    data: {
      actorId: entry.actorId,
      action: entry.action,
      entity: entry.entity,
      entityId: entry.entityId ?? null,
      ...(entry.before === undefined ? {} : { before: entry.before }),
      ...(entry.after === undefined ? {} : { after: entry.after }),
    },
  });
}
