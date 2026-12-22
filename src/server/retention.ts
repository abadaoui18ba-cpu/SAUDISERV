import 'server-only';
import { Prisma } from '@/generated/prisma/client';
import { FINISHED_MESSAGE_STATUSES, RETENTION, retentionCutoffs } from '@/domain/retention';
import { deleteCustomerTx } from './customers';
import { db } from './db';
import { deleteFiles } from './designs';
import { forgetOldSends } from './once';
import { closeByHand } from './sending';
import { withTenant, type TenantDb } from './tenant';

/** Customers looked at in one go, each then deleted in its own transaction. */
const CUSTOMER_PAGE = 200;

export type ShopRetention = {
  /** Messages deleted a year after they were made */
  messages: number;
  /** Access-log entries deleted after two years */
  accessLogs: number;
  /** Customers deleted after five quiet years */
  customers: number;
  /** Quiet customers kept because something is still owed, or they came back meanwhile */
  kept: number;
};

export type RetentionRun = ShopRetention & { shops: number; failedShops: number };

/**
 * Applies the retention rule (src/domain/retention.ts) to every shop, one after another, once the
 * messages nobody sent by hand are closed (so that they too go in time). Run every night by the worker. A shop that fails is logged and tried again the next night; the others go on.
 */
export async function applyRetention(now: Date = new Date()): Promise<RetentionRun> {
  const run: RetentionRun = { shops: 0, failedShops: 0, messages: 0, accessLogs: 0, customers: 0, kept: 0 };
  // The app role sees one shop at a time: this function only gives the shops' ids (migration "retention").
  const shops = await db().$queryRaw<{ id: string }[]>`SELECT app_shop_ids() AS id`;
  for (const { id } of shops) {
    try {
      const r = await applyShopRetention(id, now);
      run.shops += 1;
      run.messages += r.messages;
      run.accessLogs += r.accessLogs;
      run.customers += r.customers;
      run.kept += r.kept;
    } catch (err) {
      run.failedShops += 1;
      console.error('[retention] shop', id, err);
    }
  }
  return run;
}

/** No order or payment, design, measurement or change to their details since the cutoff, and no open order. */
function quiet(cutoff: Date) {
  // Designs, measurements, people, the customer's own changes and new orders all touch the customer's row.
  return Prisma.sql`c.deleted_at IS NULL AND c.updated_at < ${cutoff}
    AND NOT EXISTS (SELECT 1 FROM orders o WHERE o.customer_id = c.id AND (o.updated_at >= ${cutoff} OR (o.cancelled_at IS NULL AND o.delivered_at IS NULL)))
    AND NOT EXISTS (SELECT 1 FROM payments p JOIN orders o ON o.tenant_id = p.tenant_id AND o.id = p.order_id WHERE o.customer_id = c.id AND p.at >= ${cutoff})`;
}

async function stillQuiet(tx: TenantDb, id: string, cutoff: Date): Promise<boolean> {
  const rows = await tx.$queryRaw<{ ok: boolean }[]>`SELECT EXISTS (SELECT 1 FROM customers c WHERE c.id = ${id}::uuid AND ${quiet(cutoff)}) AS ok`;
  return rows[0]?.ok === true;
}

export async function applyShopRetention(tenantId: string, now: Date = new Date()): Promise<ShopRetention> {
  const cut = retentionCutoffs(now);
  const { messages, accessLogs } = await withTenant(tenantId, async (tx) => {
    await closeByHand(tx, now);
    await forgetOldSends(tx, now);
    const gone = await tx.outboundMessage.deleteMany({ where: { status: { in: [...FINISHED_MESSAGE_STATUSES] }, createdAt: { lt: cut.messages } } });
    const logs = await tx.$queryRaw<{ n: number }[]>`SELECT app_forget_old_access_logs() AS n`;
    return { messages: gone.count, accessLogs: logs[0]?.n ?? 0 };
  });

  let customers = 0;
  let kept = 0;
  type Row = { id: string; updated_at: Date };
  let after: Row | null = null;
  for (;;) {
    const from: Row | null = after;
    const page: Row[] = await withTenant(tenantId, (tx) =>
      tx.$queryRaw<Row[]>`
        SELECT c.id, c.updated_at FROM customers c
         WHERE ${quiet(cut.customers)} ${from ? Prisma.sql`AND (c.updated_at, c.id) > (${from.updated_at}, ${from.id}::uuid)` : Prisma.empty}
         ORDER BY c.updated_at, c.id LIMIT ${CUSTOMER_PAGE}`,
    );
    for (const row of page) {
      // Each in its own transaction, with the check made again once the customer is locked.
      const r = await withTenant(tenantId, (tx) => deleteCustomerTx(tx, row.id, { reason: 'retention', now, years: RETENTION.customerYears, stillDue: (t) => stillQuiet(t, row.id, cut.customers) }));
      if (r.ok) {
        customers += 1;
        await deleteFiles(r.keys);
      } else {
        kept += 1;
      }
    }
    if (page.length < CUSTOMER_PAGE) break;
    after = page[page.length - 1] ?? null;
  }
  return { messages, accessLogs, customers, kept };
}
