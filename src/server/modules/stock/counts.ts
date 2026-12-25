import 'server-only';
import { riyadhDay } from '@/domain/calendar';
import { parseMetres, parseQuantity, ROLL_MAX_CM, QUANTITY_MAX, isSupplyUnit } from '@/domain/modules/stock/amounts';
import type { StudioCloth } from '@/domain/modules/stock/cloth';
import { clothCountedAt } from '@/domain/modules/stock/counted';
import type { Prisma } from '@/generated/prisma/client';
import { audit } from '../../audit';
import { isUuid } from '../../ids';
import { saveOnce, type SavedBefore, type Send } from '../../once';
import type { Viewer } from '../../permissions';
import { withTenant } from '../../tenant';
import { emit } from '../events';
import { assertModule } from '../gate';
import { assertKeepsStock } from './access';
import type { FieldProblem } from './cloths';
import { loadShelf, lockCloth, studioOf } from './shelf';
import { settle, unsaidCuts, type Unsaid } from './unsaid';

/*
 * Counting (decisions 412 and 427): what is on the shelf is measured, and the difference becomes a
 * movement under the name of who counted. What moved while they were counting isn't guessed: they look
 * again.
 */

export interface CountCloth {
  id: string;
  nameAr: string;
  nameEn: string | null;
  studio: StudioCloth | null;
  /** Those with something left, as far as is written */
  rolls: { number: number; lot: string | null; leftCm: number }[];
  leftCm: number;
  countedAt: Date | null;
  /** Orders cut from it, or from nobody knows which, without a roll being said: a count sets them right */
  unsaid: number;
}

const COUNT_SELECT = {
  id: true, nameAr: true, nameEn: true, cloth: true, colour: true, pattern: true, countedAt: true,
  rolls: { where: { leftCm: { gt: 0 } }, orderBy: { number: 'asc' }, select: { number: true, lot: true, leftCm: true } },
} as const satisfies Prisma.StockClothSelect;

const countRow = (c: Prisma.StockClothGetPayload<{ select: typeof COUNT_SELECT }>, unsaid: readonly Unsaid[]): CountCloth => ({
  id: c.id, nameAr: c.nameAr, nameEn: c.nameEn, studio: studioOf(c), rolls: c.rolls, countedAt: c.countedAt,
  leftCm: c.rolls.reduce((sum, r) => sum + r.leftCm, 0),
  unsaid: unsaid.filter(({ piece: { source } }) => source.kind === 'ask' || (source.kind === 'cloth' && source.clothId === c.id)).length,
});

/** The cloths with something left, or with a cut that nobody said; those that have waited longest for a count first. */
export async function countList(viewer: Viewer): Promise<CountCloth[]> {
  assertKeepsStock(viewer);
  return withTenant(viewer.tenantId, async (tx) => {
    await assertModule(tx, 'stock');
    const unsaid = await unsaidCuts(tx);
    const cutFrom = unsaid.flatMap(({ piece: { source } }) => (source.kind === 'cloth' ? [source.clothId] : []));
    const cloths = await tx.stockCloth.findMany({
      where: { OR: [{ rolls: { some: { leftCm: { gt: 0 } } } }, { id: { in: cutFrom }, rolls: { some: {} } }] },
      orderBy: [{ countedAt: { sort: 'asc', nulls: 'first' } }, { nameAr: 'asc' }],
      select: COUNT_SELECT,
    });
    return cloths.map((c) => countRow(c, unsaid));
  });
}

/** The latest finished rolls of a cloth that its page of counting still has: cloth can turn up on one. */
const FINISHED_SHOWN = 30;

export interface CountPage extends CountCloth {
  finished: { number: number; lot: string | null }[];
  /** Orders with the cutter now that may be from it, and whose cut isn't recorded: what is cut of them already would come off twice */
  atTable: number;
}

/** A cloth to count, as long as a roll of it ever came; null when there is none. */
export async function countPage(viewer: Viewer, clothId: string): Promise<CountPage | null> {
  assertKeepsStock(viewer);
  if (!isUuid(clothId)) return null;
  return withTenant(viewer.tenantId, async (tx) => {
    await assertModule(tx, 'stock');
    const cloth = await tx.stockCloth.findFirst({ where: { id: clothId, rolls: { some: {} } }, select: COUNT_SELECT });
    if (!cloth) return null;
    const { waiting } = await loadShelf(tx);
    return {
      ...countRow(cloth, await unsaidCuts(tx)),
      finished: await tx.stockRoll.findMany({ where: { clothId, leftCm: 0 }, orderBy: { number: 'desc' }, take: FINISHED_SHOWN, select: { number: true, lot: true } }),
      atTable: waiting.filter(({ stage, source }) => stage === 'cut' && (source.kind === 'ask' || (source.kind === 'cloth' && source.clothId === clothId))).length,
    };
  });
}

export interface CountedRoll {
  number: number;
  /** What the page showed, centimetres */
  shown: number;
  /** What was measured; empty when it wasn't */
  metres: string;
}

/** `rolls`: those with something left before or after it; `counted`: how many of them were measured today, in one go or not. */
type Counted = { ok: true; counted: number; rolls: number; differenceCm: number };
export type CountResult =
  | Counted
  /** changed: a roll moved since the page was opened; empty: nothing was measured, though there is something to measure */
  | { ok: false; reason: 'notFound' | 'changed' | 'empty' }
  | { ok: false; reason: 'invalid'; problems: Record<number, FieldProblem> }
  | SavedBefore<Counted>;

/**
 * Sets a cloth's rolls to what was measured, whether or not anything is written as left on them. The
 * cloth is counted once each of its rolls with something left was measured, in one go or not. When none
 * has any, a count without a measure says that this is so.
 */
export async function countCloth(viewer: Viewer, clothId: string, typed: readonly CountedRoll[], send: Send | null = null): Promise<CountResult> {
  assertKeepsStock(viewer);
  if (!isUuid(clothId)) return { ok: false, reason: 'notFound' };
  const problems: Record<number, FieldProblem> = {};
  const read = typed.flatMap((r) => {
    if (!r.metres.trim()) return [];
    const cm = parseMetres(r.metres);
    if (cm === null || cm > ROLL_MAX_CM) problems[r.number] = 'invalid';
    return [{ number: r.number, shown: r.shown, cm: cm ?? 0 }];
  });
  if (Object.keys(problems).length) return { ok: false, reason: 'invalid', problems };
  const now = new Date();
  return saveOnce(viewer.tenantId, send, `stock.count:${clothId}`, async (tx): Promise<Counted | { ok: false; reason: 'notFound' | 'changed' | 'empty' }> => {
    await assertModule(tx, 'stock', now);
    if (!(await lockCloth(tx, clothId))) return { ok: false, reason: 'notFound' };
    const cloth = await tx.stockCloth.findUniqueOrThrow({
      where: { id: clothId },
      select: { nameAr: true, nameEn: true, countedAt: true, rolls: { select: { id: true, number: true, leftCm: true, countedAt: true } } },
    });
    if (!read.length && cloth.rolls.some((r) => r.leftCm > 0)) return { ok: false, reason: 'empty' };
    const measured = new Map<string, number>();
    let differenceCm = 0;
    for (const { number, shown, cm } of read) {
      const roll = cloth.rolls.find((r) => r.number === number);
      if (roll?.leftCm !== shown) return { ok: false, reason: 'changed' };
      measured.set(roll.id, cm);
    }
    for (const roll of cloth.rolls) {
      const difference = (measured.get(roll.id) ?? roll.leftCm) - roll.leftCm;
      if (!difference) continue;
      differenceCm += difference;
      const move = await tx.stockMove.create({ data: { rollId: roll.id, kind: 'count', cm: difference, staffId: viewer.staffId, at: now }, select: { id: true } });
      await emit(tx, 'stock.adjusted', move.id, now);
    }
    await tx.stockRoll.updateMany({ where: { id: { in: [...measured.keys()] } }, data: { countedAt: now } });
    const rolls = cloth.rolls.map((r) => ({ had: r.leftCm > 0, leftCm: measured.get(r.id) ?? r.leftCm, countedAt: measured.has(r.id) ? now : r.countedAt }));
    const countedAt = clothCountedAt(rolls, now);
    if (countedAt && (!cloth.countedAt || countedAt > cloth.countedAt)) await tx.stockCloth.update({ where: { id: clothId }, data: { countedAt } });
    await settle(tx, now);
    await audit(tx, { actorId: viewer.staffId, action: 'stock.counted', entity: 'stock_cloth', entityId: clothId, after: { nameAr: cloth.nameAr, nameEn: cloth.nameEn, rolls: measured.size, cm: differenceCm } });
    const withCloth = rolls.filter((r) => r.had || r.leftCm > 0);
    return { ok: true, counted: withCloth.filter((r) => r.countedAt && riyadhDay(r.countedAt) === riyadhDay(now)).length, rolls: withCloth.length, differenceCm };
  });
}

/* ---------- supplies ---------- */

type SuppliesCounted = { ok: true; counted: number; changed: number };
export type CountSuppliesResult =
  | SuppliesCounted
  | { ok: false; reason: 'changed' | 'empty' }
  | { ok: false; reason: 'invalid'; problems: Record<string, FieldProblem> }
  | SavedBefore<SuppliesCounted>;

/** Sets the supplies to what was counted, those that were. `shown`: the thousandths the page showed. */
export async function countSupplies(viewer: Viewer, typed: readonly { id: string; shown: number; quantity: string }[], send: Send | null = null): Promise<CountSuppliesResult> {
  assertKeepsStock(viewer);
  const named = typed.filter((t) => t.quantity.trim() && isUuid(t.id));
  if (!named.length) return { ok: false, reason: 'empty' };
  const now = new Date();
  return saveOnce(viewer.tenantId, send, 'stock.supplies', async (tx): Promise<Exclude<CountSuppliesResult, SavedBefore<SuppliesCounted>>> => {
    await assertModule(tx, 'stock', now);
    await tx.$queryRaw`SELECT id FROM stock_supplies ORDER BY id FOR UPDATE`;
    const supplies = await tx.stockSupply.findMany({ where: { id: { in: named.map((n) => n.id) } }, select: { id: true, unit: true, leftQty: true } });
    const problems: Record<string, FieldProblem> = {};
    const counts: { id: string; difference: number }[] = [];
    for (const n of named) {
      const supply = supplies.find((s) => s.id === n.id);
      if (!supply || supply.leftQty !== n.shown) return { ok: false, reason: 'changed' };
      const quantity = isSupplyUnit(supply.unit) ? parseQuantity(n.quantity, supply.unit) : null;
      if (quantity === null || quantity > QUANTITY_MAX) problems[n.id] = 'invalid';
      else counts.push({ id: n.id, difference: quantity - supply.leftQty });
    }
    if (Object.keys(problems).length) return { ok: false, reason: 'invalid', problems };
    const changed = counts.filter((c) => c.difference);
    if (changed.length) await tx.stockSupplyMove.createMany({ data: changed.map((c) => ({ supplyId: c.id, kind: 'count', quantity: c.difference, staffId: viewer.staffId, at: now })) });
    await tx.stockSupply.updateMany({ where: { id: { in: counts.map((c) => c.id) } }, data: { countedAt: now } });
    await audit(tx, { actorId: viewer.staffId, action: 'stock.supplies_counted', entity: 'tenant', entityId: viewer.tenantId, after: { supplies: counts.length, changed: changed.length } });
    return { ok: true, counted: counts.length, changed: changed.length };
  });
}
