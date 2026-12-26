import 'server-only';
import { riyadhDay, type Month } from '@/domain/calendar';
import type { LedgerEntry } from '@/domain/ledger';
import type { EventKind } from '@/domain/modules';
import type { TenantDb } from '../../tenant';
import { emit } from '../events';

/* What the stock's cloth cost the shop, for its accounts (decisions 459 and 461): a length of a roll is worth its part of what the roll cost. */

/** Cloth a count didn't find, or found, and cloth written off. One entered by mistake was never bought. */
export async function entryOf(tx: TenantDb, kind: EventKind, id: string): Promise<LedgerEntry | null> {
  if (kind !== 'stock.adjusted') return null;
  const m = await tx.stockMove.findUnique({
    where: { id }, select: { kind: true, cm: true, reason: true, at: true, roll: { select: { number: true, price: true, lengthCm: true, cloth: { select: { nameAr: true, nameEn: true } } } } },
  });
  if (!m || m.reason === 'mistake' || m.reason === 'returned' || m.roll.price === null) return null;
  const lost = Math.round((-m.cm * m.roll.price) / m.roll.lengthCm);
  return { day: riyadhDay(m.at), ref: String(m.roll.number), ...m.roll.cloth, lines: [{ account: 'loss', amount: lost }, { account: 'stock', amount: -lost }] };
}

/** What these rolls cost was put right: so is what was lost of them, in the accounts. */
export async function lossesAgain(tx: TenantDb, rollIds: readonly string[], at: Date): Promise<void> {
  const moves = await tx.stockMove.findMany({ where: { rollId: { in: [...rollIds] }, kind: { in: ['count', 'off'] } }, orderBy: [{ at: 'asc' }, { id: 'asc' }], select: { id: true } });
  for (const m of moves) await emit(tx, 'stock.adjusted', m.id, at);
}

/** What cloth cost: in halalas, and the centimetres of rolls whose price nobody typed. */
export interface ClothCost {
  cost: number;
  unpricedCm: number;
}

/** The cloth cut in each month, by when it was cut. */
export async function usedByMonth(tx: TenantDb): Promise<Map<Month, ClothCost>> {
  const rows = await tx.$queryRaw<{ month: string; cost: number; unpriced: number }[]>`
    SELECT to_char(COALESCE(m.cut_at, m.at) AT TIME ZONE 'Asia/Riyadh', 'YYYY-MM') AS month,
      COALESCE(SUM(ROUND(-m.cm::numeric * r.price / r.length_cm)), 0)::float8 AS cost, COALESCE(SUM(-m.cm) FILTER (WHERE r.price IS NULL), 0)::float8 AS unpriced
    FROM stock_moves m JOIN stock_rolls r ON r.tenant_id = m.tenant_id AND r.id = m.roll_id
    WHERE m.kind IN ('cut', 'back') GROUP BY 1`;
  return new Map(rows.map((r) => [r.month, { cost: r.cost, unpricedCm: r.unpriced }]));
}

/** The cloth cut for each of these pieces; one that nothing was cut for isn't there. */
export async function costOf(tx: TenantDb, itemIds: readonly string[]): Promise<Map<string, ClothCost>> {
  if (!itemIds.length) return new Map();
  const rows = await tx.$queryRaw<{ item_id: string; cost: number; unpriced: number }[]>`
    SELECT m.item_id, COALESCE(SUM(ROUND(-m.cm::numeric * r.price / r.length_cm)), 0)::float8 AS cost, COALESCE(SUM(-m.cm) FILTER (WHERE r.price IS NULL), 0)::float8 AS unpriced
    FROM stock_moves m JOIN stock_rolls r ON r.tenant_id = m.tenant_id AND r.id = m.roll_id
    WHERE m.kind IN ('cut', 'back') AND m.item_id = ANY(${[...itemIds]}::uuid[]) GROUP BY 1`;
  return new Map(rows.map((r) => [r.item_id, { cost: r.cost, unpricedCm: r.unpriced }]));
}

/** What a metre of each cloth cost the last time, for the price of a thobe: those with a price. */
export async function metrePrices(tx: TenantDb): Promise<{ id: string; nameAr: string; nameEn: string | null; metre: number }[]> {
  const rows = await tx.stockCloth.findMany({
    where: { active: true, rolls: { some: { price: { not: null } } } }, orderBy: [{ nameAr: 'asc' }],
    select: { id: true, nameAr: true, nameEn: true, rolls: { where: { price: { not: null } }, orderBy: { number: 'desc' }, take: 1, select: { price: true, lengthCm: true } } },
  });
  return rows.flatMap(({ rolls: [r], ...c }) => (!r || r.price === null ? [] : [{ ...c, metre: Math.round((r.price * 100) / r.lengthCm) }]));
}
