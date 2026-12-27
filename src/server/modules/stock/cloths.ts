import 'server-only';
import { riyadhDay, type Day } from '@/domain/calendar';
import { CLOTHS, COLOURS, isCustomColour, parsePrice, PATTERNS } from '@/domain/catalog';
import { seesCosts } from '@/domain/modules/stock/access';
import { isLengthUnit, LOT_MAX, metresInput, parseLength, parseMetres, readLot, ROLL_MAX_CM } from '@/domain/amounts';
import { CLOTH_NAME_MAX, CLOTH_TEXT_MAX, isOffReason, LABELS_AT_ONCE, ROLLS_AT_ONCE, type OffReason, type StudioCloth } from '@/domain/modules/stock/cloth';
import { makesInOneLot, type CutPlan } from '@/domain/modules/stock/plan';
import { weeksLeft } from '@/domain/modules/stock/pace';
import { runsLow, type ClothState } from '@/domain/modules/stock/standing';
import { audit } from '../../audit';
import { nextNumber } from '../../counters';
import { isUuid } from '../../ids';
import { saveOnce, type SavedBefore, type Send } from '../../once';
import type { Viewer } from '../../permissions';
import { withTenant } from '../../tenant';
import { emit } from '../events';
import { assertModule } from '../gate';
import type { GoodsComing } from '../registry';
import { assertChoosesCloth, assertKeepsStock } from './access';
import { cameWith, onTheWay, type CameWith } from './ahead';
import { paceNow, type ClothPace } from './history';
import { lossesAgain } from './ledger';
import { loadShelf, lockCloth, studioOf, type Piece, type Shelf, type ShelfCloth } from './shelf';

/*
 * The shop's cloths and their rolls (decisions 405, 406 and 416): the list, a cloth's page, taking rolls
 * in, and writing one off. What a roll cost goes only to the owner, whatever the page asks for.
 */

/** What is left of a roll at its own price, halalas; null when nobody typed one. */
function worthOf(rolls: ShelfCloth['rolls']): { worth: number; unpriced: number } {
  const priced = rolls.filter((r) => r.price !== null);
  return { worth: priced.reduce((sum, r) => sum + Math.round(((r.price ?? 0) * r.cm) / r.lengthCm), 0), unpriced: rolls.length - priced.length };
}

/** An order that waits for a cloth, as the lists show it. */
export interface WaitingOrder {
  itemId: string;
  number: number;
  who: string;
  nameAr: string;
  nameEn: string | null;
  quantity: number;
  /** The whole order's centimetres; null when the shop hasn't said what such a piece takes */
  cm: number | null;
  promisedOn: Day;
  atCutting: boolean;
  plan: CutPlan | null;
}

export const waitingOrder = (p: Piece, plan: CutPlan | undefined): WaitingOrder => ({
  itemId: p.itemId, number: p.number, who: p.who, nameAr: p.nameAr, nameEn: p.nameEn, quantity: p.quantity, cm: p.pieceCm === null ? null : p.pieceCm * p.quantity,
  promisedOn: p.promisedOn, atCutting: p.stage === 'cut', plan: plan ?? null,
});

export interface ClothRow {
  id: string;
  nameAr: string;
  nameEn: string | null;
  origin: string | null;
  supplier: string | null;
  studio: StudioCloth | null;
  active: boolean;
  rolls: number;
  leftCm: number;
  heldCm: number;
  freeCm: number;
  minCm: number | null;
  /** The shop's own thobes that the free cloth still makes: in all, and the most from one dye lot; null while nobody typed what one takes */
  makes: number | null;
  inOneLot: number | null;
  /** Weeks the free cloth lasts at the shop's own pace; null when too little was cut to say */
  weeks: number | null;
  state: ClothState;
  low: boolean;
  countedAt: Date | null;
  /** Ordered from a supplier, and not here yet */
  coming: GoodsComing[];
}

export interface ClothList {
  cloths: ClothRow[];
  leftCm: number;
  heldCm: number;
  rolls: number;
  makes: number | null;
  /** Orders that wait for cloth of the shop's */
  waiting: number;
  /** Orders without enough cloth */
  short: (WaitingOrder & { clothId: string; clothAr: string; clothEn: string | null })[];
  /** The owner's alone */
  worth: { halalas: number; unpriced: number } | null;
  /** The shop said what its thobe takes */
  measured: boolean;
}

/** The list of cloths, what is in the shop and what is free of it. */
export async function clothList(viewer: Viewer, now: Date = new Date()): Promise<ClothList> {
  assertChoosesCloth(viewer);
  return withTenant(viewer.tenantId, async (tx) => {
    await assertModule(tx, 'stock', now);
    const shelf = await loadShelf(tx);
    const pace = await paceNow(tx, now);
    const ahead = await onTheWay(tx, now);
    const all = shelf.cloths.map((c) => rowOf(c, shelf, pace, ahead.get(c.id)));
    const rolls = shelf.cloths.flatMap((c) => c.rolls);
    const { worth, unpriced } = worthOf(rolls);
    const short = shelf.waiting.flatMap((p) => {
      const plan = shelf.plans.get(p.itemId);
      const source = p.source;
      const cloth = source.kind === 'cloth' ? shelf.cloths.find((c) => c.id === source.clothId) : undefined;
      return plan?.missing && cloth ? [{ ...waitingOrder(p, plan), clothId: cloth.id, clothAr: cloth.nameAr, clothEn: cloth.nameEn }] : [];
    });
    return {
      cloths: all.filter((c) => c.active || c.rolls).sort((a, b) => Number(b.active) - Number(a.active)),
      leftCm: all.reduce((sum, c) => sum + c.leftCm, 0),
      heldCm: all.reduce((sum, c) => sum + c.heldCm, 0),
      rolls: rolls.length,
      makes: shelf.thobeCm === null ? null : all.reduce((sum, c) => sum + (c.makes ?? 0), 0),
      waiting: shelf.plans.size,
      short,
      worth: seesCosts(viewer.role) ? { halalas: worth, unpriced } : null,
      measured: shelf.thobeCm !== null,
    };
  });
}

function rowOf(c: ShelfCloth, shelf: Shelf, pace: ClothPace, coming: GoodsComing[] = []): ClothRow {
  const { standing: s } = c;
  return {
    id: c.id, nameAr: c.nameAr, nameEn: c.nameEn, origin: c.origin, supplier: c.supplier, studio: c.studio, active: c.active, minCm: c.minCm, countedAt: c.countedAt,
    rolls: c.rolls.length, leftCm: s.leftCm, heldCm: s.heldCm, freeCm: s.freeCm, makes: s.makes, state: s.state, low: runsLow(s.state, c.minCm),
    inOneLot: shelf.thobeCm === null ? null : makesInOneLot(s.free, shelf.thobeCm),
    weeks: weeksLeft(s.freeCm, pace.cutCm.get(c.id) ?? 0, pace.daysOf.get(c.id) ?? 0), coming,
  };
}

export interface RollRow {
  number: number;
  lot: string | null;
  lengthCm: number;
  leftCm: number;
  /** The shop's own thobes it still makes */
  makes: number | null;
  /** Halalas, for the owner: the whole roll, and what is left of it */
  price: number | null;
  worth: number | null;
}

const rollRow = (r: ShelfCloth['rolls'][number], thobeCm: number | null, costs: boolean): RollRow => ({
  number: r.number, lot: r.lot, lengthCm: r.lengthCm, leftCm: r.cm, makes: thobeCm === null ? null : Math.floor(r.cm / thobeCm),
  price: costs ? r.price : null, worth: costs && r.price !== null ? Math.round((r.price * r.cm) / r.lengthCm) : null,
});

export interface ClothPage extends ClothRow {
  rollCm: number | null;
  /** A roll of it came once: it can be counted, whatever is written as left */
  counts: boolean;
  rollRows: RollRow[];
  lots: number;
  orders: WaitingOrder[];
  /** The owner's alone */
  costs: { worth: number; unpriced: number } | null;
}

export async function clothPage(viewer: Viewer, id: string, now: Date = new Date()): Promise<ClothPage | null> {
  assertChoosesCloth(viewer);
  if (!isUuid(id)) return null;
  return withTenant(viewer.tenantId, async (tx) => {
    await assertModule(tx, 'stock', now);
    const shelf = await loadShelf(tx);
    const cloth = shelf.cloths.find((c) => c.id === id);
    if (!cloth) return null;
    const pace = await paceNow(tx, now);
    const costs = seesCosts(viewer.role);
    return {
      ...rowOf(cloth, shelf, pace, (await onTheWay(tx, now)).get(id)),
      rollCm: cloth.rollCm,
      counts: cloth.rolls.length > 0 || (await tx.stockRoll.findFirst({ where: { clothId: id }, select: { id: true } })) !== null,
      rollRows: cloth.rolls.map((r) => rollRow(r, shelf.thobeCm, costs)),
      lots: new Set(cloth.rolls.map((r) => r.lot ?? `roll ${r.number}`)).size,
      orders: shelf.waiting.filter((p) => shelf.plans.has(p.itemId) && p.source.kind === 'cloth' && p.source.clothId === id).map((p) => waitingOrder(p, shelf.plans.get(p.itemId))),
      costs: costs ? worthOf(cloth.rolls) : null,
    };
  });
}

/* ---------- a cloth of the list ---------- */

export interface ClothInput {
  nameAr: string;
  nameEn: string;
  origin: string;
  supplier: string;
  /** The studio's cloth it is: all three, or none */
  cloth: string;
  colour: string;
  pattern: string;
  rollMetres: string;
  minMetres: string;
  active: boolean;
}
export type ClothInputField = 'nameAr' | 'nameEn' | 'origin' | 'supplier' | 'cloth' | 'colour' | 'pattern' | 'rollMetres' | 'minMetres';
export type FieldProblem = 'required' | 'invalid' | 'tooLong';
export type Problems<F extends string> = Partial<Record<F, FieldProblem>>;

/** A cloth's own columns, as they are kept. */
interface ClothData {
  nameAr: string;
  nameEn: string | null;
  origin: string | null;
  supplier: string | null;
  cloth: string | null;
  colour: string | null;
  pattern: string | null;
  rollCm: number | null;
  minCm: number | null;
  active: boolean;
}

const oneLine = (text: string): string | null => text.replace(/\s+/g, ' ').trim() || null;

function readClothInput(input: ClothInput): { problems: Problems<ClothInputField>; data: ClothData } {
  const problems: Problems<ClothInputField> = {};
  const text = (field: 'nameAr' | 'nameEn' | 'origin' | 'supplier', max: number): string | null => {
    const value = oneLine(input[field]);
    if (value && value.length > max) problems[field] = 'tooLong';
    return value;
  };
  const metres = (field: 'rollMetres' | 'minMetres'): number | null => {
    const cm = input[field].trim() ? parseMetres(input[field]) : null;
    if (input[field].trim() && (cm === null || cm > ROLL_MAX_CM * (field === 'minMetres' ? 100 : 1) || (field === 'rollMetres' && !cm))) problems[field] = 'invalid';
    return cm;
  };
  const nameAr = text('nameAr', CLOTH_NAME_MAX);
  if (!nameAr) problems.nameAr = 'required';
  const studio = [input.cloth, input.colour, input.pattern];
  const named = studio.filter(Boolean).length;
  if (named) {
    if (!(CLOTHS as readonly string[]).includes(input.cloth)) problems.cloth = input.cloth ? 'invalid' : 'required';
    if (!COLOURS.some((c) => c.code === input.colour) && !isCustomColour(input.colour)) problems.colour = input.colour ? 'invalid' : 'required';
    if (!(PATTERNS as readonly string[]).includes(input.pattern)) problems.pattern = input.pattern ? 'invalid' : 'required';
  }
  return {
    problems,
    data: {
      nameAr: nameAr ?? '', nameEn: text('nameEn', CLOTH_NAME_MAX), origin: text('origin', CLOTH_TEXT_MAX), supplier: text('supplier', CLOTH_TEXT_MAX),
      cloth: named ? input.cloth : null, colour: named ? input.colour : null, pattern: named ? input.pattern : null,
      rollCm: metres('rollMetres'), minCm: metres('minMetres'), active: input.active,
    },
  };
}

type Saved = { ok: true; id: string };
export type SaveClothResult = Saved | { ok: false; reason: 'notFound' } | { ok: false; reason: 'invalid'; problems: Problems<ClothInputField> } | SavedBefore<Saved>;

/** Adds a cloth to the list, or changes one (`id`). */
export async function saveCloth(viewer: Viewer, id: string | null, input: ClothInput, send: Send | null = null): Promise<SaveClothResult> {
  assertKeepsStock(viewer);
  if (id !== null && !isUuid(id)) return { ok: false, reason: 'notFound' };
  const { problems, data } = readClothInput(input);
  if (Object.keys(problems).length) return { ok: false, reason: 'invalid', problems };
  return saveOnce(viewer.tenantId, send, `stock.cloth:${id ?? 'new'}`, async (tx): Promise<Saved | { ok: false; reason: 'notFound' }> => {
    await assertModule(tx, 'stock');
    if (!id) {
      const cloth = await tx.stockCloth.create({ data, select: { id: true } });
      await audit(tx, { actorId: viewer.staffId, action: 'stock.cloth_added', entity: 'stock_cloth', entityId: cloth.id, after: { nameAr: data.nameAr, nameEn: data.nameEn } });
      return { ok: true, id: cloth.id };
    }
    if (!(await lockCloth(tx, id))) return { ok: false, reason: 'notFound' };
    const before = await tx.stockCloth.findUniqueOrThrow({ where: { id } });
    const changed = (Object.keys(data) as (keyof ClothData)[]).filter((k) => before[k] !== data[k]);
    if (changed.length) {
      await tx.stockCloth.update({ where: { id }, data });
      await audit(tx, { actorId: viewer.staffId, action: 'stock.cloth_changed', entity: 'stock_cloth', entityId: id, after: { nameAr: data.nameAr, nameEn: data.nameEn, changed } });
    }
    return { ok: true, id };
  });
}

/** A cloth's own fields, for its form; null when there is none. */
export async function clothFields(viewer: Viewer, id: string): Promise<(ClothInput & { id: string }) | null> {
  assertKeepsStock(viewer);
  if (!isUuid(id)) return null;
  return withTenant(viewer.tenantId, async (tx) => {
    await assertModule(tx, 'stock');
    const c = await tx.stockCloth.findUnique({ where: { id } });
    if (!c) return null;
    const metres = (cm: number | null) => (cm === null ? '' : metresInput(cm));
    return {
      id: c.id, nameAr: c.nameAr, nameEn: c.nameEn ?? '', origin: c.origin ?? '', supplier: c.supplier ?? '', cloth: c.cloth ?? '', colour: c.colour ?? '', pattern: c.pattern ?? '',
      rollMetres: metres(c.rollCm), minMetres: metres(c.minCm), active: c.active,
    };
  });
}

/* ---------- rolls ---------- */

/** The cloths that rolls can be taken in for: those on offer, by name. `roll`: a roll's usual length, metres as typed. `coming`: what was ordered of it. */
export async function clothChoices(viewer: Viewer, now: Date = new Date()): Promise<{ id: string; nameAr: string; nameEn: string | null; roll: string; coming: GoodsComing[] }[]> {
  assertKeepsStock(viewer);
  return withTenant(viewer.tenantId, async (tx) => {
    await assertModule(tx, 'stock', now);
    const ahead = await onTheWay(tx, now);
    const cloths = await tx.stockCloth.findMany({ where: { active: true }, orderBy: [{ nameAr: 'asc' }, { createdAt: 'asc' }], select: { id: true, nameAr: true, nameEn: true, rollCm: true } });
    return cloths.map((c) => ({ id: c.id, nameAr: c.nameAr, nameEn: c.nameEn, roll: c.rollCm === null ? '' : metresInput(c.rollCm), coming: ahead.get(c.id) ?? [] }));
  });
}

export interface RollInput {
  length: string;
  lot: string;
  /** For the whole roll, riyals */
  price: string;
}
export type RollField = 'length' | 'lot' | 'price';

/** `clothId`: whose rolls they are, also when the form names another cloth the second time it is sent. */
type TakenIn = { ok: true; clothId: string; numbers: number[]; cm: number };
export type TakeInResult =
  | TakenIn
  | { ok: false; reason: 'notFound' | 'empty' }
  | { ok: false; reason: 'invalid'; problems: Problems<RollField>[] }
  | SavedBefore<TakenIn>;

/** Takes rolls of a cloth in, several at once: each gets the shop's next number. Only the owner writes what they cost. */
export async function takeRollsIn(viewer: Viewer, clothId: string, unit: string, rolls: readonly RollInput[], send: Send | null = null): Promise<TakeInResult> {
  assertKeepsStock(viewer);
  if (!isUuid(clothId) || !isLengthUnit(unit)) return { ok: false, reason: 'notFound' };
  if (!rolls.length || rolls.length > ROLLS_AT_ONCE) return { ok: false, reason: 'empty' };
  const costs = seesCosts(viewer.role);
  const problems = rolls.map((): Problems<RollField> => ({}));
  const read = rolls.map((r, i) => {
    const p = problems[i] ?? {};
    const cm = parseLength(r.length, unit);
    if (!cm || cm > ROLL_MAX_CM) p.length = r.length.trim() ? 'invalid' : 'required';
    const lot = readLot(r.lot);
    if (lot && lot.length > LOT_MAX) p.lot = 'tooLong';
    const price = costs && r.price.trim() ? parsePrice(r.price) : null;
    if (costs && r.price.trim() && price === null) p.price = 'invalid';
    return { cm: cm ?? 0, lot, price };
  });
  if (problems.some((p) => Object.keys(p).length)) return { ok: false, reason: 'invalid', problems };
  const now = new Date();
  return saveOnce(viewer.tenantId, send, 'stock.in', async (tx): Promise<TakenIn | { ok: false; reason: 'notFound' }> => {
    await assertModule(tx, 'stock', now);
    if (!(await lockCloth(tx, clothId))) return { ok: false, reason: 'notFound' };
    const numbers: number[] = [];
    for (const r of read) {
      const number = await nextNumber(tx, 'roll');
      const roll = await tx.stockRoll.create({ data: { clothId, number, lot: r.lot, lengthCm: r.cm, price: r.price, createdAt: now }, select: { id: true } });
      await tx.stockMove.create({ data: { rollId: roll.id, kind: 'in', cm: r.cm, staffId: viewer.staffId, at: now } });
      numbers.push(number);
    }
    const cm = read.reduce((sum, r) => sum + r.cm, 0);
    const { nameAr, nameEn } = await tx.stockCloth.findUniqueOrThrow({ where: { id: clothId }, select: { nameAr: true, nameEn: true } });
    await audit(tx, { actorId: viewer.staffId, action: 'stock.rolls_in', entity: 'stock_cloth', entityId: clothId, after: { nameAr, nameEn, rolls: numbers.length, cm } });
    return { ok: true, clothId, numbers, cm };
  });
}

export interface RollPage extends RollRow {
  clothId: string;
  nameAr: string;
  nameEn: string | null;
  studio: StudioCloth | null;
  inOn: Day;
  /** The purchase order it came with */
  came: CameWith | null;
  moves: { id: string; kind: string; cm: number; at: Date; orderNumber: number | null; reason: string | null; staffAr: string | null; staffEn: string | null }[];
}

export async function rollPage(viewer: Viewer, number: number, now: Date = new Date()): Promise<RollPage | null> {
  assertChoosesCloth(viewer);
  return withTenant(viewer.tenantId, async (tx) => {
    await assertModule(tx, 'stock', now);
    const r = await tx.stockRoll.findFirst({
      where: { number },
      select: {
        id: true, number: true, lot: true, lengthCm: true, leftCm: true, price: true, createdAt: true, clothId: true,
        cloth: { select: { nameAr: true, nameEn: true, cloth: true, colour: true, pattern: true } },
        moves: {
          orderBy: [{ at: 'desc' }, { id: 'desc' }], take: 100,
          select: { id: true, kind: true, cm: true, at: true, reason: true, item: { select: { order: { select: { number: true } } } }, staff: { select: { nameAr: true, nameEn: true } } },
        },
      },
    });
    if (!r) return null;
    const thobe = await tx.stockNeed.findFirst({ where: { garmentType: { kind: 'thobe' } }, select: { cm: true } });
    return {
      ...rollRow({ id: r.id, number: r.number, lot: r.lot, lengthCm: r.lengthCm, cm: r.leftCm, price: r.price }, thobe?.cm ?? null, seesCosts(viewer.role)),
      clothId: r.clothId, nameAr: r.cloth.nameAr, nameEn: r.cloth.nameEn, studio: studioOf(r.cloth), inOn: riyadhDay(r.createdAt), came: await cameWith(tx, r.number, now),
      moves: r.moves.map((m) => ({ id: m.id, kind: m.kind, cm: m.cm, at: m.at, reason: m.reason, orderNumber: m.item?.order.number ?? null, staffAr: m.staff?.nameAr ?? null, staffEn: m.staff?.nameEn ?? null })),
    };
  });
}

export interface RollLabel {
  number: number;
  lot: string | null;
  lengthCm: number;
  inOn: Day;
  nameAr: string;
  nameEn: string | null;
  origin: string | null;
}

/** What goes on the labels of these rolls, by their number: never what they cost. */
export async function rollLabels(viewer: Viewer, numbers: readonly number[]): Promise<RollLabel[]> {
  assertKeepsStock(viewer);
  return withTenant(viewer.tenantId, async (tx) => {
    await assertModule(tx, 'stock');
    const rolls = await tx.stockRoll.findMany({
      where: { number: { in: numbers.slice(0, LABELS_AT_ONCE) } }, orderBy: { number: 'asc' },
      select: { number: true, lot: true, lengthCm: true, createdAt: true, cloth: { select: { nameAr: true, nameEn: true, origin: true } } },
    });
    return rolls.map(({ cloth, createdAt, ...r }) => ({ ...r, ...cloth, inOn: riyadhDay(createdAt) }));
  });
}

export type ChangeRollResult = { ok: true } | { ok: false; reason: 'notFound' } | { ok: false; reason: 'invalid'; problems: Problems<'lot' | 'price'> };

/** Puts a roll's dye lot right, or what it cost (the owner). Its length changes only by a count. */
export async function changeRoll(viewer: Viewer, number: number, input: { lot: string; price: string }): Promise<ChangeRollResult> {
  assertKeepsStock(viewer);
  const costs = seesCosts(viewer.role);
  const lot = readLot(input.lot);
  const price = costs && input.price.trim() ? parsePrice(input.price) : null;
  const problems: Problems<'lot' | 'price'> = { ...(lot && lot.length > LOT_MAX ? { lot: 'tooLong' as const } : {}), ...(costs && input.price.trim() && price === null ? { price: 'invalid' as const } : {}) };
  if (Object.keys(problems).length) return { ok: false, reason: 'invalid', problems };
  return withTenant(viewer.tenantId, async (tx): Promise<ChangeRollResult> => {
    await assertModule(tx, 'stock');
    const before = await tx.stockRoll.findFirst({ where: { number }, select: { id: true, lot: true, price: true } });
    if (!before) return { ok: false, reason: 'notFound' };
    const after = { lot, price: costs ? price : before.price };
    if (after.lot === before.lot && after.price === before.price) return { ok: true };
    await tx.stockRoll.update({ where: { id: before.id }, data: after });
    if (after.price !== before.price) await lossesAgain(tx, [before.id], new Date());
    await audit(tx, { actorId: viewer.staffId, action: 'stock.roll_changed', entity: 'stock_roll', entityId: before.id, before: { lot: before.lot, price: before.price }, after: { number, ...after } });
    return { ok: true };
  });
}

type WrittenOff = { ok: true; cm: number };
export type WriteOffResult = WrittenOff | { ok: false; reason: 'notFound' | 'reason' | 'metres' | 'required' | 'tooMuch' | 'changed' } | SavedBefore<WrittenOff>;

/** Writes off what is left of a roll, or a part of it, with the reason. `shown`: the centimetres the page showed; it is refused when they changed since. */
export async function writeOff(viewer: Viewer, number: number, input: { reason: string; all: boolean; metres: string; shown: number }, send: Send | null = null): Promise<WriteOffResult> {
  assertKeepsStock(viewer);
  if (!isOffReason(input.reason)) return { ok: false, reason: 'reason' };
  const reason: OffReason = input.reason;
  const part = input.all ? null : parseMetres(input.metres);
  if (!input.all && !part) return { ok: false, reason: input.metres.trim() ? 'metres' : 'required' };
  const now = new Date();
  return saveOnce(viewer.tenantId, send, `stock.off:${number}`, async (tx): Promise<WrittenOff | { ok: false; reason: 'notFound' | 'tooMuch' | 'changed' }> => {
    await assertModule(tx, 'stock', now);
    const found = await tx.stockRoll.findFirst({ where: { number }, select: { clothId: true } });
    if (!found) return { ok: false, reason: 'notFound' };
    await lockCloth(tx, found.clothId);
    const roll = await tx.stockRoll.findFirstOrThrow({ where: { number }, select: { id: true, leftCm: true, cloth: { select: { nameAr: true, nameEn: true } } } });
    if (roll.leftCm !== input.shown) return { ok: false, reason: 'changed' };
    const cm = part ?? roll.leftCm;
    if (!cm || cm > roll.leftCm) return { ok: false, reason: 'tooMuch' };
    const move = await tx.stockMove.create({ data: { rollId: roll.id, kind: 'off', cm: -cm, reason, staffId: viewer.staffId, at: now }, select: { id: true } });
    await emit(tx, 'stock.adjusted', move.id, now);
    await audit(tx, { actorId: viewer.staffId, action: 'stock.written_off', entity: 'stock_roll', entityId: roll.id, after: { number, ...roll.cloth, cm, reason } });
    return { ok: true, cm };
  });
}
