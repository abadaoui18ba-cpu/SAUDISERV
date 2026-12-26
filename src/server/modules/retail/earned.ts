import 'server-only';
import { Prisma } from '@/generated/prisma/client';
import { firstOf, isMonth, lastOf, monthAfter, monthOf, addDays, riyadhDay, riyadhMoment, type Day, type Month } from '@/domain/calendar';
import { isGoodsUnit, type GoodsUnit } from '@/domain/modules/retail/item';
import { VAT_PERCENT } from '@/domain/order';
import { vatStatus } from '@/domain/shop';
import { showrooms, type BranchOption } from '../../orders';
import type { Viewer } from '../../permissions';
import { withTenant, type TenantDb } from '../../tenant';
import type { GoodsCost } from '../registry';
import { assertModule } from '../gate';
import { assertManagesProducts } from './access';
import { COSTS, LOST, WORTH } from './costs';

/*
 * What the products earned (decisions 497 and 499): what they sold for, before VAT, less what they cost the shop on the day they
 * were sold. What came back is taken off as it was sold, in the showroom that sold it.
 */

/** Months the page goes back to. */
export const MONTHS_BACK = 24;

/** A movement with its size, its item and what that cost. */
const MOVED = Prisma.sql`retail_moves m
  JOIN retail_sizes s ON s.tenant_id = m.tenant_id AND s.id = m.size_id JOIN retail_items i ON i.tenant_id = s.tenant_id AND i.id = s.item_id ${COSTS}`;

/** With the line of the sale too, and what was sold on it. */
const SOLD = Prisma.sql`${MOVED}
  JOIN order_items l ON l.tenant_id = m.tenant_id AND l.id = m.item_id JOIN orders o ON o.tenant_id = l.tenant_id AND o.id = l.order_id
  JOIN retail_moves f ON f.tenant_id = m.tenant_id AND f.item_id = m.item_id AND f.kind = 'sold'`;

export interface EarnedRow {
  id: string;
  nameAr: string;
  nameEn: string | null;
  unit: GoodsUnit;
  /** Pieces or centimetres, less what came back */
  sold: number;
  /** Before VAT, where the shop is registered */
  sales: number;
  /** Null while nobody said what one costs */
  cost: number | null;
}

export interface EarnedView {
  month: Month;
  today: Day;
  before: Month | null;
  after: Month | null;
  branches: BranchOption[];
  branchId: string | null;
  /** What earned the most first; those nobody knows the cost of last */
  rows: EarnedRow[];
  sales: number;
  /** Of those whose cost is known */
  cost: number;
  earned: number;
  /** Items sold whose cost nobody knows: they aren't in what was earned */
  unpriced: number;
  /** What it cost, of what was lost */
  lost: number;
  /** The amounts are before VAT */
  vat: boolean;
}

export async function earnedView(viewer: Viewer, asked: { month: string | null; branchId: string | null }, now: Date = new Date()): Promise<EarnedView> {
  assertManagesProducts(viewer);
  return withTenant(viewer.tenantId, async (tx) => {
    await assertModule(tx, 'retail', now);
    const today = riyadhDay(now), current = monthOf(today);
    const first = await tx.retailMove.findFirst({ where: { kind: 'sold' }, orderBy: { at: 'asc' }, select: { at: true } });
    const oldest = [monthAfter(current, -MONTHS_BACK), first ? monthOf(riyadhDay(first.at)) : current].sort().at(-1) ?? current;
    const month = asked.month && isMonth(asked.month) && asked.month <= current && asked.month >= oldest ? asked.month : current;
    const branches = await showrooms(tx), branchId = branches.find((b) => b.id === asked.branchId)?.id ?? null;
    const during = Prisma.sql`m.at >= ${riyadhMoment(firstOf(month))} AND m.at < ${riyadhMoment(addDays(lastOf(month), 1))}`;
    const shop = await tx.tenant.findFirstOrThrow({ select: { vatNumber: true, noVat: true, invoicesFrom: true } }), registered = vatStatus(shop) === 'registered';
    // A line before VAT is as its tax invoice has it, so that this page and the accounts say the same; a sale that waits for its invoice has VAT in its prices too.
    const net = Prisma.sql`COALESCE(
      (SELECT (v.lines -> (l.position - 1) ->> 'net')::numeric FROM invoices v WHERE v.tenant_id = o.tenant_id AND v.order_id = o.id AND v.type = 'invoice' ORDER BY v.issued_at LIMIT 1),
      ROUND(l.total * CASE WHEN ${registered} AND o.created_at >= COALESCE(${shop.invoicesFrom}::timestamptz, '-infinity') THEN 100.0 / ${100 + VAT_PERCENT} ELSE 1 END))`;
    const rows = await tx.$queryRaw<{ id: string; name_ar: string; name_en: string | null; unit: string; sold: number; sales: number; cost: number | null; unknown: boolean }[]>`
      SELECT i.id, i.name_ar, i.name_en, i.unit, SUM(-m.quantity)::float8 AS sold,
        SUM(ROUND(${net} * m.quantity / f.quantity))::float8 AS sales, SUM(-${WORTH})::float8 AS cost, BOOL_OR(${WORTH} IS NULL) AS unknown
      FROM ${SOLD} WHERE m.kind IN ('sold', 'back') AND ${during} ${branchId ? Prisma.sql`AND o.branch_id = ${branchId}::uuid` : Prisma.empty} GROUP BY i.tenant_id, i.id`;
    const [lost] = await tx.$queryRaw<{ worth: number }[]>`
      SELECT COALESCE(SUM(-${WORTH}), 0)::float8 AS worth FROM ${MOVED} WHERE ${LOST} AND ${during} ${branchId ? Prisma.sql`AND m.branch_id = ${branchId}::uuid` : Prisma.empty}`;
    // One sold and one brought back of another day may have cost otherwise.
    const all = rows.filter((r) => r.sold || r.sales || r.cost).map((r): EarnedRow => ({ id: r.id, nameAr: r.name_ar, nameEn: r.name_en, unit: isGoodsUnit(r.unit) ? r.unit : 'piece', sold: r.sold, sales: r.sales, cost: r.unknown ? null : (r.cost ?? 0) }));
    const known = all.filter((r) => r.cost !== null), sales = all.reduce((s, r) => s + r.sales, 0), cost = known.reduce((s, r) => s + (r.cost ?? 0), 0);
    const earned = (r: EarnedRow) => (r.cost === null ? -Infinity : r.sales - r.cost);
    return {
      month, today, before: month > oldest ? monthAfter(month, -1) : null, after: month < current ? monthAfter(month) : null, branches, branchId,
      rows: all.sort((a, b) => (earned(a) === earned(b) ? b.sales - a.sales : earned(b) - earned(a))), sales, cost, earned: known.reduce((s, r) => s + r.sales, 0) - cost, unpriced: all.length - known.length, lost: lost?.worth ?? 0, vat: registered,
    };
  });
}

/**
 * For the accounts: what the products sold in each month cost, and what was lost of them, in each showroom or branch. It reads
 * every movement there is: each one's worth is worked out once (the OFFSET keeps it so), and only what came back asks for its sale.
 */
export async function goodsByMonth(tx: TenantDb): Promise<Map<Month, GoodsCost[]>> {
  const rows = await tx.$queryRaw<{ month: string; branch_id: string; cost: number; lost: number; unpriced: string[] }[]>`
    SELECT month, branch_id, COALESCE(SUM(cost), 0)::float8 AS cost, COALESCE(SUM(lost), 0)::float8 AS lost, COALESCE(ARRAY_AGG(item_id) FILTER (WHERE sold <> 0 AND unknown), '{}') AS unpriced FROM (
      SELECT month, branch_id, item_id, SUM(-worth) FILTER (WHERE sale) AS cost, SUM(-worth) FILTER (WHERE NOT sale) AS lost, SUM(quantity) FILTER (WHERE sale) AS sold, BOOL_OR(worth IS NULL) AS unknown FROM (
        SELECT to_char(m.at AT TIME ZONE 'Asia/Riyadh', 'YYYY-MM') AS month, i.id AS item_id, m.quantity, m.kind IN ('sold', 'back') AS sale, ${WORTH} AS worth,
          CASE m.kind WHEN 'back' THEN (SELECT f.branch_id FROM retail_moves f WHERE f.tenant_id = m.tenant_id AND f.item_id = m.item_id AND f.kind = 'sold') ELSE m.branch_id END AS branch_id
        FROM ${MOVED} WHERE m.kind IN ('sold', 'back') OR ${LOST} OFFSET 0
      ) moved GROUP BY 1, 2, 3
    ) items GROUP BY 1, 2`;
  const months = new Map<Month, GoodsCost[]>();
  for (const r of rows) months.set(r.month, [...(months.get(r.month) ?? []), { branchId: r.branch_id, cost: r.cost, lost: r.lost, unpriced: r.unpriced }]);
  return months;
}

/** For the dashboard's sales by week, which are by the day of each order: what was kept of a sale that was taken back has the day of the first one. */
export async function soldBefore(tx: TenantDb, from: Date): Promise<{ sold: Day; written: Day; amount: number }[]> {
  return tx.$queryRaw<{ sold: Day; written: Day; amount: number }[]>`
    SELECT to_char(m.sold_at AT TIME ZONE 'Asia/Riyadh', 'YYYY-MM-DD') AS sold, to_char(o.created_at AT TIME ZONE 'Asia/Riyadh', 'YYYY-MM-DD') AS written, SUM(l.total)::int AS amount
    FROM retail_moves m JOIN order_items l ON l.tenant_id = m.tenant_id AND l.id = m.item_id JOIN orders o ON o.tenant_id = l.tenant_id AND o.id = l.order_id
    WHERE m.kind = 'sold' AND m.sold_at IS NOT NULL AND m.at >= ${from} AND o.created_at >= ${from} AND o.cancelled_at IS NULL GROUP BY 1, 2`;
}
