import 'server-only';
import { Prisma } from '@/generated/prisma/client';
import { costsAfter } from '@/domain/modules/retail/cost';
import type { TenantDb } from '../../tenant';

/*
 * What one piece or metre of a product costs the shop (decision 497): a row of retail_costs for each time some
 * came, and for each time somebody typed it, with what one costs from then on. Whoever changes a row holds the
 * item, and works out again what follows from it.
 */

/** Holds the items whose costs are about to change, always in the same order. */
export async function lockItems(tx: TenantDb, ids: readonly string[]): Promise<void> {
  const inOrder = [...new Set(ids)].sort();
  if (inOrder.length) await tx.$queryRaw`SELECT id FROM retail_items WHERE id = ANY(${inOrder}::uuid[]) ORDER BY id FOR UPDATE`;
}

/** Works an item's costs out again, from what came, what there was then and what was typed. */
export async function workOut(tx: TenantDb, itemId: string): Promise<void> {
  const rows = await tx.$queryRaw<{ id: string; since: Date; each: number | null; cost: number | null; came: number | null }[]>`
    SELECT c.id, c.since, c.each, c.cost, m.quantity AS came FROM retail_costs c LEFT JOIN retail_moves m ON m.tenant_id = c.tenant_id AND m.id = c.move_id
    WHERE c.item_id = ${itemId}::uuid ORDER BY c.since, c.id`;
  if (!rows.length) return;
  const moments = [...new Set(rows.map((r) => r.since.getTime()))];
  // What moved before the first moment, between the first and the second, and so on.
  const moved = await tx.$queryRaw<{ part: number; sum: number }[]>`
    SELECT width_bucket(m.at, ${moments.map((t) => new Date(t))}::timestamptz[]) AS part, SUM(m.quantity)::float8 AS sum
    FROM retail_moves m JOIN retail_sizes s ON s.tenant_id = m.tenant_id AND s.id = m.size_id WHERE s.item_id = ${itemId}::uuid GROUP BY 1`;
  // What came at one moment in several sizes came one after the other.
  let moment = -1, came = 0;
  const costs = costsAfter(
    rows.map((r) => {
      const n = moments.indexOf(r.since.getTime());
      if (n !== moment) [moment, came] = [n, 0];
      const step = { came: r.came, had: moved.reduce((sum, m) => (m.part <= n ? sum + m.sum : sum), 0) + came, each: r.each };
      came += r.came ?? 0;
      return step;
    }),
  );
  for (const [i, r] of rows.entries()) if (r.cost !== (costs[i] ?? null)) await tx.retailCost.update({ where: { id: r.id }, data: { cost: costs[i] ?? null } });
}

/** What came, and what one of it cost: null while nobody knows it. The items are held. */
export async function cameAt(tx: TenantDb, came: readonly { itemId: string; moveId: string; each: number | null }[], since: Date): Promise<void> {
  if (!came.length) return;
  await tx.retailCost.createMany({ data: came.map((c) => ({ ...c, since })) });
  for (const id of new Set(came.map((c) => c.itemId))) await workOut(tx, id);
}

/** Somebody typed what one costs: from now on, or in place of what was typed last. The item is held. */
export async function typeCost(tx: TenantDb, itemId: string, each: number, now: Date): Promise<void> {
  const last = await tx.retailCost.findFirst({ where: { itemId }, orderBy: [{ since: 'desc' }, { id: 'desc' }], select: { id: true, moveId: true } });
  if (last?.moveId === null) await tx.retailCost.update({ where: { id: last.id }, data: { each } });
  else await tx.retailCost.create({ data: { itemId, since: now, each } });
  await workOut(tx, itemId);
}

/** What one of these costs now, by the item; one that nobody knows isn't there. */
export async function costsNow(tx: TenantDb, itemIds?: readonly string[]): Promise<Map<string, number>> {
  const rows = await tx.$queryRaw<{ item_id: string; cost: number | null }[]>`
    SELECT DISTINCT ON (item_id) item_id, cost FROM retail_costs WHERE ${itemIds ? Prisma.sql`item_id = ANY(${[...itemIds]}::uuid[])` : Prisma.sql`true`} ORDER BY item_id, since DESC, id DESC`;
  return new Map(rows.flatMap((r) => (r.cost === null ? [] : [[r.item_id, r.cost] as const])));
}

/**
 * In a query: what a movement's goods were worth when they were sold, came back, were lost or were found. `m`, `s` and `i` are
 * its movement, size and item. Before anybody said what one costs, it is what one cost first; null while nobody has.
 */
export const WORTH = Prisma.sql`ROUND(m.quantity::numeric / CASE i.unit WHEN 'metre' THEN 100 ELSE 1 END * COALESCE(
  (SELECT c.cost FROM retail_costs c WHERE c.tenant_id = m.tenant_id AND c.item_id = i.id AND c.cost IS NOT NULL AND c.since <= COALESCE(m.sold_at, m.at) ORDER BY c.since DESC, c.id DESC LIMIT 1),
  (SELECT c.cost FROM retail_costs c WHERE c.tenant_id = m.tenant_id AND c.item_id = i.id AND c.cost IS NOT NULL ORDER BY c.since, c.id LIMIT 1)))`;
