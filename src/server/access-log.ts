import 'server-only';
import type { TenantDb } from './tenant';
import type { Viewer } from './permissions';

/**
 * The access log (brief section 7): who opened or exported a customer's personal data, and
 * when. The customer's page and the design studio (which shows the measurements) both log.
 */
export type AccessAction = 'customer.view' | 'customer.export';

/** Opening the same customer again within this time is not logged again. */
export const VIEW_LOG_EVERY_MINUTES = 10;

export async function logAccess(tx: TenantDb, viewer: Viewer, customerId: string, action: AccessAction, now: Date): Promise<void> {
  if (action === 'customer.view') {
    const since = new Date(now.getTime() - VIEW_LOG_EVERY_MINUTES * 60_000);
    const recent = await tx.accessLog.findFirst({
      where: { staffId: viewer.staffId, customerId, action, at: { gte: since } },
      select: { id: true },
    });
    if (recent) return;
  }
  await tx.accessLog.create({ data: { staffId: viewer.staffId, customerId, action, at: now } });
}
