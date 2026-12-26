import 'server-only';
import { isGoodsUnit, SHELF_MAX, sizeName, type GoodsUnit } from '@/domain/modules/retail/item';
import { byShelf } from '@/domain/modules/retail/ready';
import { uuidv7 } from '../../ids';
import type { TenantDb } from '../../tenant';
import type { GoodsBy, ShelfGoods, StockGood } from '../registry';
import { cameAt, lockItems, workOut } from './costs';
import { goodsBranches } from './items';
import { addMoves, sizesOf } from './shelf';

/*
 * What the products give whoever buys for the shop (decision 498): their sizes, taking in what a supplier brought to a
 * branch's shelf at what it cost, and what goes back. It counts in thousandths, as purchasing does for everything but
 * cloth; the shelf in pieces and centimetres. The items are held first, then their shelves.
 */

const ONE: Record<GoodsUnit, number> = { piece: 1000, metre: 10 };
export const toShelf = (thousandths: number, unit: GoodsUnit) => Math.round(thousandths / ONE[unit]);
const fromShelf = (quantity: number, unit: GoodsUnit) => quantity * ONE[unit];

/** Each size by its own name: "شماغ (58)". What the shop wants to have is for each showroom that knows what it has. */
export async function goods(tx: TenantDb): Promise<StockGood[]> {
  const branches = await goodsBranches(tx);
  const items = await tx.retailItem.findMany({
    select: { nameAr: true, nameEn: true, group: true, ready: true, unit: true, min: true, active: true, sizes: { orderBy: { position: 'asc' }, select: { id: true, label: true, active: true, shelf: { select: { branchId: true, has: true, knownSince: true } } } } },
  });
  return items.sort(byShelf).flatMap((i) => {
    const unit = isGoodsUnit(i.unit) ? i.unit : 'piece';
    return i.sizes.map((s): StockGood => {
      const at = (branchId: string) => branches.find((b) => b.id === branchId), known = s.shelf.filter((x) => x.knownSince && at(x.branchId)), rooms = known.filter((x) => at(x.branchId)?.showroom).length;
      return {
        kind: 'goods', id: s.id, ...sizeName(i, s.label), studio: null, unit, active: i.active && s.active, free: fromShelf(known.reduce((sum, x) => sum + x.has, 0), unit), short: 0,
        min: i.min === null || !rooms ? null : fromShelf(i.min * rooms, unit), roll: null, supplier: null,
      };
    });
  });
}

/** What isn't sold any more isn't counted: nobody could count it to nothing. */
export async function stillAt(tx: TenantDb, branchId: string): Promise<number> {
  const there = await tx.retailSize.findMany({ where: { active: true, item: { active: true }, shelf: { some: { branchId, has: { gt: 0 } } } }, distinct: ['itemId'], select: { itemId: true } });
  return there.length;
}

export async function shelfIn(tx: TenantDb, { branchId, ref, sizes: came }: ShelfGoods<{ each: number | null }>, by: GoodsBy): Promise<string[] | null> {
  if (!came.length) return [];
  const sizes = await sizesOf(tx, came.map((c) => c.sizeId));
  const moves = came.flatMap((c) => {
    const size = sizes.get(c.sizeId), quantity = size ? toShelf(c.quantity, size.unit) : 0;
    return !size || quantity <= 0 || quantity > SHELF_MAX[size.unit] ? [] : [{ move: { id: uuidv7(), sizeId: size.id, branchId, kind: 'in', quantity, ref, ...by }, cost: { itemId: size.itemId, each: c.each } }];
  });
  if (moves.length < came.length) return null;
  await lockItems(tx, moves.map((m) => m.cost.itemId));
  await addMoves(tx, moves.map((m) => m.move));
  await cameAt(tx, moves.map((m) => ({ ...m.cost, moveId: m.move.id })), by.at);
  return moves.map((m) => m.move.id);
}

/** How much of each size there is in a branch, held until the transaction ends. */
async function heldShelf(tx: TenantDb, branchId: string, sizeIds: readonly string[]): Promise<Map<string, { has: number; countedAt: Date | null }>> {
  const ids = [...new Set(sizeIds)].sort();
  const rows = await tx.$queryRaw<{ size_id: string; has: number; counted_at: Date | null }[]>`
    SELECT size_id, "left" AS has, counted_at FROM retail_shelf WHERE branch_id = ${branchId}::uuid AND size_id = ANY(${ids}::uuid[]) ORDER BY size_id FOR UPDATE`;
  return new Map(rows.map((r) => [r.size_id, { has: r.has, countedAt: r.counted_at }]));
}

const sums = (moves: readonly { sizeId: string; quantity: number }[]): Map<string, number> => {
  const by = new Map<string, number>();
  for (const m of moves) by.set(m.sizeId, (by.get(m.sizeId) ?? 0) + m.quantity);
  return by;
};

type Going = ShelfGoods<{ came: string | null }>;

/** What goes back, or didn't after all, as the shelf counts it, with its item: the items are held, and then their shelves. */
async function going(tx: TenantDb, goods: Going) {
  const sizes = await sizesOf(tx, goods.sizes.map((s) => s.sizeId));
  const rows = goods.sizes.flatMap(({ sizeId, quantity, came }) => { const size = sizes.get(sizeId), q = size ? toShelf(quantity, size.unit) : 0; return size && q ? [{ sizeId, itemId: size.itemId, quantity: q, cameId: came }] : []; });
  await lockItems(tx, rows.map((r) => r.itemId));
  return { rows, shelf: await heldShelf(tx, goods.branchId, rows.map((r) => r.sizeId)) };
}

/** `sign`: -1 for what goes back, 1 for what didn't. What it cost goes with it, and what the rest costs is worked out again. */
async function moveBack(tx: TenantDb, goods: Going, rows: Awaited<ReturnType<typeof going>>['rows'], sign: 1 | -1, by: GoodsBy): Promise<void> {
  await addMoves(tx, rows.map(({ sizeId, quantity, cameId }) => ({ ...by, sizeId, branchId: goods.branchId, kind: 'off', reason: 'returned', quantity: sign * quantity, ref: goods.ref, cameId })));
  for (const itemId of new Set(rows.flatMap((r) => (r.cameId ? [r.itemId] : [])))) await workOut(tx, itemId);
}

export async function shelfOut(tx: TenantDb, goods: Going, by: GoodsBy): Promise<boolean> {
  const { rows, shelf } = await going(tx, goods);
  if ([...sums(rows)].some(([sizeId, quantity]) => (shelf.get(sizeId)?.has ?? 0) < quantity)) return false;
  await moveBack(tx, goods, rows, -1, by);
  return true;
}

export async function shelfBack(tx: TenantDb, goods: Going & { wentAt: Date }, by: GoodsBy): Promise<void> {
  const { rows, shelf } = await going(tx, goods);
  await moveBack(tx, goods, rows.filter((r) => { const at = shelf.get(r.sizeId)?.countedAt; return !at || at <= goods.wentAt; }), 1, by);
}

export async function shelfUndo(tx: TenantDb, ids: readonly string[], by: GoodsBy): Promise<boolean> {
  if (!ids.length) return true;
  const came = await tx.retailMove.findMany({ where: { id: { in: [...ids] }, kind: 'in' }, select: { id: true, sizeId: true, branchId: true, quantity: true, ref: true, size: { select: { itemId: true } } } });
  const branchId = came[0]?.branchId;
  if (!branchId) return true;
  await lockItems(tx, came.map((m) => m.size.itemId));
  const shelf = await heldShelf(tx, branchId, came.map((m) => m.sizeId));
  if ([...sums(came)].some(([sizeId, quantity]) => (shelf.get(sizeId)?.has ?? 0) < quantity)) return false;
  await addMoves(tx, came.map((m) => ({ ...by, sizeId: m.sizeId, branchId, kind: 'off', reason: 'mistake', quantity: -m.quantity, ref: m.ref, cameId: m.id })));
  await tx.retailCost.deleteMany({ where: { moveId: { in: came.map((m) => m.id) } } });
  for (const itemId of new Set(came.map((m) => m.size.itemId))) await workOut(tx, itemId);
  return true;
}

export async function priceShelf(tx: TenantDb, prices: readonly { move: string; each: number | null }[]): Promise<void> {
  const rows = await tx.retailCost.findMany({ where: { moveId: { in: prices.map((p) => p.move) } }, select: { id: true, itemId: true, moveId: true, each: true } });
  const changed = rows.flatMap((r) => { const each = prices.find((p) => p.move === r.moveId)?.each ?? null; return each === r.each ? [] : [{ ...r, each }]; });
  await lockItems(tx, changed.map((r) => r.itemId));
  for (const r of changed) await tx.retailCost.update({ where: { id: r.id }, data: { each: r.each } });
  for (const itemId of new Set(changed.map((r) => r.itemId))) await workOut(tx, itemId);
}
