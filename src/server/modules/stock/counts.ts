import 'server-only';
import { parseMetres, parseQuantity, ROLL_MAX_CM, QUANTITY_MAX, isSupplyUnit } from '@/domain/modules/stock/amounts';
import { audit } from '../../audit';
import { isUuid } from '../../ids';
import { saveOnce, type SavedBefore, type Send } from '../../once';
import type { Viewer } from '../../permissions';
import { withTenant, type TenantDb } from '../../tenant';
import { emit } from '../events';
import { assertModule } from '../gate';
import { assertKeepsStock } from './access';
import type { FieldProblem } from './cloths';
import { unsaidCuts } from './history';
import { lockCloth, studioOf } from './shelf';
import type { StudioCloth } from '@/domain/modules/stock/cloth';

/*
 * Counting (decision 412): what is on the shelf is measured, and the difference becomes a movement under
 * the name of who counted. What moved while they were counting isn't guessed: they look again.
 */

export interface CountCloth {
  id: string;
  nameAr: string;
  nameEn: string | null;
  studio: StudioCloth | null;
  rolls: { number: number; lot: string | null; leftCm: number }[];
  leftCm: number;
  countedAt: Date | null;
  /** Orders cut from it without a roll being said: a count sets them right */
  unsaid: number;
}

/** The cloths with something left, those that have waited longest for a count first. */
export async function countList(viewer: Viewer): Promise<CountCloth[]> {
  assertKeepsStock(viewer);
  return withTenant(viewer.tenantId, async (tx) => {
    await assertModule(tx, 'stock');
    const unsaid = await unsaidCuts(tx);
    const cloths = await tx.stockCloth.findMany({
      where: { rolls: { some: { leftCm: { gt: 0 } } } },
      orderBy: [{ countedAt: { sort: 'asc', nulls: 'first' } }, { nameAr: 'asc' }],
      select: { id: true, nameAr: true, nameEn: true, cloth: true, colour: true, pattern: true, countedAt: true, rolls: { where: { leftCm: { gt: 0 } }, orderBy: { number: 'asc' }, select: { number: true, lot: true, leftCm: true } } },
    });
    return cloths.map((c) => ({
      id: c.id, nameAr: c.nameAr, nameEn: c.nameEn, studio: studioOf(c), rolls: c.rolls, countedAt: c.countedAt,
      leftCm: c.rolls.reduce((sum, r) => sum + r.leftCm, 0),
      unsaid: unsaid.filter((u) => u.piece.source.kind === 'ask' || (u.piece.source.kind === 'cloth' && u.piece.source.clothId === c.id)).length,
    }));
  });
}

export interface CountedRoll {
  number: number;
  /** What the page showed, centimetres */
  shown: number;
  /** What was measured; empty when it wasn't */
  metres: string;
}

type Counted = { ok: true; counted: number; rolls: number; differenceCm: number };
export type CountResult =
  | Counted
  /** changed: a roll moved since the page was opened; empty: nothing was measured */
  | { ok: false; reason: 'notFound' | 'changed' | 'empty' }
  | { ok: false; reason: 'invalid'; problems: Record<number, FieldProblem> }
  | SavedBefore<Counted>;

/** Sets a cloth's rolls to what was measured. Every roll with something left was measured: the cloth is counted. */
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
  if (!read.length) return { ok: false, reason: 'empty' };
  const now = new Date();
  return saveOnce(viewer.tenantId, send, `stock.count:${clothId}`, async (tx): Promise<Counted | { ok: false; reason: 'notFound' | 'changed' }> => {
    await assertModule(tx, 'stock', now);
    if (!(await lockCloth(tx, clothId))) return { ok: false, reason: 'notFound' };
    const cloth = await tx.stockCloth.findUniqueOrThrow({ where: { id: clothId }, select: { nameAr: true, nameEn: true, rolls: { select: { id: true, number: true, leftCm: true } } } });
    const rolls = read.map((r) => ({ ...r, roll: cloth.rolls.find((x) => x.number === r.number) }));
    if (rolls.some((r) => r.roll?.leftCm !== r.shown)) return { ok: false, reason: 'changed' };
    let differenceCm = 0;
    for (const { roll, cm } of rolls) {
      const difference = roll ? cm - roll.leftCm : 0;
      if (!roll || !difference) continue;
      differenceCm += difference;
      const move = await tx.stockMove.create({ data: { rollId: roll.id, kind: 'count', cm: difference, staffId: viewer.staffId, at: now }, select: { id: true } });
      await emit(tx, 'stock.adjusted', move.id, now);
    }
    const withCloth = cloth.rolls.filter((r) => r.leftCm > 0);
    if (withCloth.every((r) => read.some((x) => x.number === r.number))) await tx.stockCloth.update({ where: { id: clothId }, data: { countedAt: now } });
    await settle(tx);
    await audit(tx, { actorId: viewer.staffId, action: 'stock.counted', entity: 'stock_cloth', entityId: clothId, after: { nameAr: cloth.nameAr, nameEn: cloth.nameEn, rolls: read.length, cm: differenceCm } });
    return { ok: true, counted: read.length, rolls: withCloth.length, differenceCm };
  });
}

/** Orders that waited for someone to say their roll, and that the counts have set right since: they wait no more. */
async function settle(tx: TenantDb): Promise<void> {
  const waiting = await tx.stockItem.findMany({ where: { unsaid: true, cutAt: null, item: { is: { stage: { notIn: ['new', 'cut'] } } } }, select: { itemId: true } });
  if (!waiting.length) return;
  const still = new Set((await unsaidCuts(tx)).map((u) => u.piece.itemId));
  const settled = waiting.filter((w) => !still.has(w.itemId)).map((w) => w.itemId);
  if (settled.length) await tx.stockItem.updateMany({ where: { itemId: { in: settled } }, data: { unsaid: false } });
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
