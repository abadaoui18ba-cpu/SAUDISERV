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

/**
 * Works an item's costs out again, from what came, what there was then and what was typed. What went back to who sold it,
 * or was typed by mistake, never counts, as if its delivery had been that much smaller: what stays costs what it cost.
 */
export async function workOut(tx: TenantDb, itemId: string): Promise<void> {
  const rows = await tx.$queryRaw<{ id: string; since: Date; each: number | null; cost: number | null; came: number | null }[]>`
    SELECT c.id, c.since, c.each, c.cost, m.quantity + COALESCE((SELECT SUM(g.quantity) FROM retail_moves g WHERE g.tenant_id = m.tenant_id AND g.came_id = m.id), 0)::int AS came
    FROM retail_costs c LEFT JOIN retail_moves m ON m.tenant_id = c.tenant_id AND m.id = c.move_id
    WHERE c.item_id = ${itemId}::uuid ORDER BY c.since, c.id`;
  if (!rows.length) return;
  const moments = [...new Set(rows.map((r) => r.since.getTime()))];
  // What moved before the first moment, between the first and the second, and so on. What a first count found was there before all of it; what went back is taken off when it came.
  const moved = await tx.$queryRaw<{ part: number; sum: number }[]>`
    SELECT CASE m.kind WHEN 'start' THEN 0 ELSE width_bucket(COALESCE(g.at, m.at), ${moments.map((t) => new Date(t))}::timestamptz[]) END AS part, SUM(m.quantity)::float8 AS sum
    FROM retail_moves m JOIN retail_sizes s ON s.tenant_id = m.tenant_id AND s.id = m.size_id LEFT JOIN retail_moves g ON g.tenant_id = m.tenant_id AND g.id = m.came_id WHERE s.item_id = ${itemId}::uuid GROUP BY 1`;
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

/** First counts of these items found what was there before: what came at a price since is averaged with it. The items are held. */
export async function foundBefore(tx: TenantDb, itemIds: readonly string[]): Promise<void> {
  const priced = await tx.retailCost.findMany({ where: { itemId: { in: [...itemIds] }, moveId: { not: null }, each: { not: null } }, distinct: ['itemId'], select: { itemId: true } });
  for (const { itemId } of priced) await workOut(tx, itemId);
}

/** In a query: the movement `m` is what a count didn't find, less what it did, or what was written off that isn't a mistake and didn't go back to who sold it. */
export const LOST = Prisma.sql`(m.kind = 'count' OR (m.kind = 'off' AND m.reason IN ('damaged', 'gift', 'own')))`;

export interface LastCost {
  id: string;
  since: Date;
  /** Somebody typed it; else it came with goods */
  typed: boolean;
  /** Something was sold or lost at it: another cost in its place would change what that left */
  used: boolean;
}

/** What was said last of what one costs; null while nobody said it. What was sold before anybody did takes what was said first. */
export async function lastCost(tx: TenantDb, itemId: string): Promise<LastCost | null> {
  const [last] = await tx.$queryRaw<LastCost[]>`
    SELECT c.id, c.since, c.move_id IS NULL AS typed, EXISTS (
      SELECT 1 FROM retail_moves m JOIN retail_sizes s ON s.tenant_id = m.tenant_id AND s.id = m.size_id
       WHERE s.item_id = c.item_id AND (m.kind IN ('sold', 'back') OR ${LOST}) AND (COALESCE(m.sold_at, m.at) >= c.since
          OR NOT EXISTS (SELECT 1 FROM retail_costs e WHERE e.item_id = c.item_id AND e.each IS NOT NULL AND (e.since, e.id) < (c.since, c.id)))
    ) AS used
    FROM retail_costs c WHERE c.item_id = ${itemId}::uuid AND c.each IS NOT NULL ORDER BY c.since DESC, c.id DESC LIMIT 1`;
  return last ?? null;
}

/**
 * Somebody typed what one costs: from now on, and what was sold keeps the cost of its day. `past`: what was said last was
 * a mistake, and this takes its place for what was sold at it too. The item is held.
 */
export async function typeCost(tx: TenantDb, itemId: string, each: number, past: boolean, now: Date): Promise<void> {
  const last = await lastCost(tx, itemId);
  if (last?.typed && (past || !last.used)) await tx.retailCost.update({ where: { id: last.id }, data: { each } });
  // One that came with goods stays as it came: what is typed at the same moment is read after it.
  else await tx.retailCost.create({ data: { itemId, since: last && past ? last.since : now, each } });
  await workOut(tx, itemId);
}

/** What one of these costs now, by the item; one that nobody knows isn't there. */
export async function costsNow(tx: TenantDb, itemIds?: readonly string[]): Promise<Map<string, number>> {
  const rows = await tx.$queryRaw<{ item_id: string; cost: number | null }[]>`
    SELECT DISTINCT ON (item_id) item_id, cost FROM retail_costs WHERE ${itemIds ? Prisma.sql`item_id = ANY(${[...itemIds]}::uuid[])` : Prisma.sql`true`} ORDER BY item_id, since DESC, id DESC`;
  return new Map(rows.flatMap((r) => (r.cost === null ? [] : [[r.item_id, r.cost] as const])));
}

/** In a query: `k`, what one of each item `i` cost and since when, the first one first. A list for each item, since a question about years of sales looks into it for every movement. */
export const COSTS = Prisma.sql`LEFT JOIN (SELECT item_id, ARRAY_AGG(since ORDER BY since, id) AS since, ARRAY_AGG(cost ORDER BY since, id) AS cost FROM retail_costs WHERE cost IS NOT NULL GROUP BY item_id) k ON k.item_id = i.id`;

/**
 * What a movement's goods were worth when they were sold, came back, were lost or were found: `m` and `i` are its movement and
 * its item, `k` is COSTS. Before anybody said what one costs, it is what one cost first; null while nobody has.
 */
export const WORTH = Prisma.sql`ROUND(m.quantity::numeric / CASE i.unit WHEN 'metre' THEN 100 ELSE 1 END * k.cost[GREATEST(1, WIDTH_BUCKET(COALESCE(m.sold_at, m.at), k.since))])`;
