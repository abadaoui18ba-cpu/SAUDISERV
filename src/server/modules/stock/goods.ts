import 'server-only';
import { QUANTITY_MAX } from '@/domain/amounts';
import { nextNumber } from '../../counters';
import type { TenantDb } from '../../tenant';
import type { GoodsBy, GoodsIn, GoodsOut, RollNow, StockGood } from '../registry';
import { lossesAgain } from './ledger';
import { loadShelf, lockCloth } from './shelf';
import { loadSupplies } from './supplies';

/*
 * What the stock gives whoever buys for the shop (decisions 434 and 435): its list with how much there is
 * of each, taking in what a supplier brought, and what goes back to it. Locks go cloths first, then
 * supplies, each by its id, then the rolls' number.
 */

/** The cloths and the supplies, by name. */
export async function goods(tx: TenantDb): Promise<StockGood[]> {
  const { cloths } = await loadShelf(tx);
  const supplies = await loadSupplies(tx);
  return [
    ...cloths.map((c): StockGood => ({
      kind: 'cloth', id: c.id, nameAr: c.nameAr, nameEn: c.nameEn, studio: c.studio, unit: null, active: c.active,
      free: c.standing.freeCm, short: c.standing.shortCm, min: c.minCm, roll: c.rollCm, supplier: c.supplier,
    })),
    ...supplies.map((s): StockGood => ({
      kind: 'supply', id: s.id, nameAr: s.nameAr, nameEn: s.nameEn, studio: null, unit: s.unit, active: s.active, free: s.leftQty, short: 0, min: s.min, roll: null, supplier: null,
    })),
  ];
}

const inOrder = (ids: readonly string[]): string[] => [...new Set(ids)].sort();

/** Holds these cloths and supplies until the transaction ends; false when one of them isn't there. */
async function lockGoods(tx: TenantDb, cloths: readonly string[], supplies: readonly string[]): Promise<boolean> {
  for (const id of inOrder(cloths)) if (!(await lockCloth(tx, id))) return false;
  for (const id of inOrder(supplies)) {
    const found = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM stock_supplies WHERE id = ${id}::uuid FOR UPDATE`;
    if (!found.length) return false;
  }
  return true;
}

/** How much of each supply, when one is there more than once. */
function bySupply(supplies: GoodsIn['supplies']): Map<string, number> {
  const sums = new Map<string, number>();
  for (const s of supplies) sums.set(s.supplyId, (sums.get(s.supplyId) ?? 0) + s.quantity);
  return sums;
}

export async function takeIn(tx: TenantDb, { rolls, supplies }: GoodsIn, { staffId, at }: GoodsBy): Promise<number[] | null> {
  const more = bySupply(supplies);
  if (!(await lockGoods(tx, rolls.map((r) => r.clothId), [...more.keys()]))) return null;
  // Nothing is taken in unless all of it is: whoever asked may go on after a refusal.
  const there = await tx.stockSupply.findMany({ where: { id: { in: [...more.keys()] } }, select: { id: true, leftQty: true } });
  if (there.some((s) => s.leftQty + (more.get(s.id) ?? 0) > QUANTITY_MAX)) return null;
  for (const [supplyId, quantity] of more) await tx.stockSupplyMove.create({ data: { supplyId, kind: 'in', quantity, staffId, at } });
  const numbers: number[] = [];
  for (const r of rolls) {
    const number = await nextNumber(tx, 'roll');
    const roll = await tx.stockRoll.create({ data: { clothId: r.clothId, number, lot: r.lot, lengthCm: r.cm, price: r.price, createdAt: at }, select: { id: true } });
    await tx.stockMove.create({ data: { rollId: roll.id, kind: 'in', cm: r.cm, staffId, at } });
    numbers.push(number);
  }
  return numbers;
}

export async function rollsNow(tx: TenantDb, numbers: readonly number[]): Promise<Map<number, RollNow>> {
  const rolls = await tx.stockRoll.findMany({ where: { number: { in: [...numbers] } }, select: { number: true, clothId: true, lengthCm: true, leftCm: true, _count: { select: { moves: true } } } });
  // The movement that brought it is the only one of a roll that nobody touched since.
  return new Map(rolls.map((r) => [r.number, { clothId: r.clothId, leftCm: r.leftCm, whole: r._count.moves === 1 && r.leftCm === r.lengthCm }]));
}

/**
 * What goes back comes off the stock as written off, for its reason. No event says so, unlike a roll that
 * the shop writes off by itself: who sold it owes it back, and that is said where it was bought.
 */
export async function takeOut(tx: TenantDb, { rolls, supplies }: GoodsOut, reason: 'returned' | 'mistake', { staffId, at }: GoodsBy): Promise<{ ok: true; left: Map<number, number> } | { ok: false; roll: number | null; supplyId: string | null }> {
  const found = await rollsNow(tx, rolls);
  const less = bySupply(supplies);
  await lockGoods(tx, [...found.values()].map((r) => r.clothId), [...less.keys()]);
  const now = await rollsNow(tx, rolls);
  const left = new Map<number, number>();
  for (const number of new Set(rolls)) {
    const roll = now.get(number);
    if (!roll?.leftCm || (reason === 'mistake' && !roll.whole)) return { ok: false, roll: number, supplyId: null };
    left.set(number, roll.leftCm);
  }
  for (const [supplyId, quantity] of less) {
    const supply = await tx.stockSupply.findUnique({ where: { id: supplyId }, select: { leftQty: true } });
    if (!supply || supply.leftQty < quantity) return { ok: false, roll: null, supplyId };
  }
  for (const [number, cm] of left) {
    const { id } = await tx.stockRoll.findFirstOrThrow({ where: { number }, select: { id: true } });
    await tx.stockMove.create({ data: { rollId: id, kind: 'off', cm: -cm, reason, staffId, at } });
  }
  for (const [supplyId, quantity] of less) await tx.stockSupplyMove.create({ data: { supplyId, kind: 'off', quantity: -quantity, reason, staffId, at } });
  return { ok: true, left };
}

/** One that has something on it again was found by a count: what it found stands. */
export async function putBack(tx: TenantDb, { rolls, supplies }: { rolls: readonly { number: number; cm: number }[]; supplies: GoodsOut['supplies'] }, { staffId, at }: GoodsBy): Promise<void> {
  const more = bySupply(supplies);
  await lockGoods(tx, [...(await rollsNow(tx, rolls.map((r) => r.number))).values()].map((r) => r.clothId), [...more.keys()]);
  for (const { number, cm } of rolls) {
    const roll = await tx.stockRoll.findFirst({ where: { number, leftCm: 0 }, select: { id: true } });
    if (roll && cm) await tx.stockMove.create({ data: { rollId: roll.id, kind: 'off', cm, reason: 'returned', staffId, at } });
  }
  for (const [supplyId, quantity] of more) await tx.stockSupplyMove.create({ data: { supplyId, kind: 'off', quantity, reason: 'returned', staffId, at } });
}

/** One whose price somebody typed since keeps it. */
export async function priceRolls(tx: TenantDb, numbers: readonly number[], from: number | null, to: number | null): Promise<void> {
  if (!numbers.length || from === to) return;
  const rolls = (await tx.stockRoll.findMany({ where: { number: { in: [...numbers] }, price: from }, select: { id: true } })).map((r) => r.id);
  await tx.stockRoll.updateMany({ where: { id: { in: rolls } }, data: { price: to } });
  await lossesAgain(tx, rolls, new Date());
}
