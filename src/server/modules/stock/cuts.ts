import 'server-only';
import { parseMetres, ROLL_MAX_CM } from '@/domain/modules/stock/amounts';
import { measuredSince, movesOf, putRight, type Length, type Part } from '@/domain/modules/stock/counted';
import { planStands } from '@/domain/modules/stock/plan';
import { joined, readSaid, ROLLS_A_CUT, type FromRoll } from '@/domain/modules/stock/said';
import type { Prisma } from '@/generated/prisma/client';
import { audit } from '../../audit';
import { isUuid } from '../../ids';
import { lockOrder } from '../../locks';
import { saveOnce, type SavedBefore, type Send } from '../../once';
import type { Viewer } from '../../permissions';
import type { TenantDb } from '../../tenant';
import { emit } from '../events';
import { assertModule } from '../gate';
import type { CutterRefusal, CutterSays } from '../registry';
import { assertKeepsStock } from './access';
import { loadPiece, loadShelf, lockCloth, uncut, type Piece } from './shelf';
import { cutTimes, settle, unsaidCuts } from './unsaid';

/*
 * The cuts (decisions 409 to 411 and 427): which rolls an order was cut from, recorded once, put right
 * when it was wrong, and more cloth cut for the same order. What is left on a roll changes only by the
 * movements written here (the database's own rule). Always in this order: the order's row, the cloth,
 * the supplies.
 *
 * A cut can be told long after it was made, and what was measured in between has it already: the order
 * then gets its roll, and the roll keeps what was found on it.
 */

/** What an order's piece was cut from: a roll, with each length that came off it, the first cut first. */
export interface CutRoll extends FromRoll {
  rollId: string;
  clothId: string;
  lot: string | null;
  lengths: Length[];
}

/** By the piece, its rolls by their number; one that nothing was cut for, or all of it taken back, isn't there. */
export async function cutsOf(tx: TenantDb, itemIds: readonly string[]): Promise<Map<string, CutRoll[]>> {
  if (!itemIds.length) return new Map();
  const moves = await tx.stockMove.findMany({
    where: { itemId: { in: [...itemIds] } },
    select: { itemId: true, cm: true, at: true, cutAt: true, roll: { select: { id: true, number: true, lot: true, clothId: true } } },
  });
  const cuts = new Map<string, CutRoll[]>();
  for (const { itemId, cm, at, cutAt, roll: { id: rollId, ...roll } } of moves) {
    if (!itemId) continue;
    const rolls = cuts.get(itemId) ?? [];
    cuts.set(itemId, rolls);
    const cut = rolls.find((r) => r.rollId === rollId) ?? { rollId, ...roll, cm: 0, lengths: [] };
    if (!rolls.includes(cut)) rolls.push(cut);
    cut.cm -= cm;
    // What goes back names the moment it was cut, as what comes off does.
    const moment = cutAt ?? at;
    const length = cut.lengths.find((l) => l.cutAt.getTime() === moment.getTime());
    if (length) length.cm -= cm;
    else cut.lengths.push({ cm: -cm, cutAt: moment });
  }
  return new Map([...cuts].flatMap(([itemId, rolls]) => {
    const left = rolls.filter((r) => r.cm > 0).map((r) => ({ ...r, lengths: r.lengths.filter((l) => l.cm > 0).sort((a, b) => a.cutAt.getTime() - b.cutAt.getTime()) }));
    return left.length ? [[itemId, left.sort((a, b) => a.number - b.number)] as const] : [];
  }));
}

const total = (lengths: readonly { cm: number }[]) => lengths.reduce((sum, l) => sum + l.cm, 0);
const partsOf = (r: CutRoll): Part[] => r.lengths.map((l) => ({ id: r.rollId, amount: l.cm, cutAt: l.cutAt }));

/** Writes what the stock knows of a piece. The caller holds its order, so nobody writes the same row. */
export async function saveItem(tx: TenantDb, itemId: string, data: Omit<Prisma.StockItemUncheckedUpdateInput, 'itemId' | 'tenantId'>): Promise<void> {
  const { count } = await tx.stockItem.updateMany({ where: { itemId }, data });
  if (!count) await tx.stockItem.create({ data: { ...(data as Omit<Prisma.StockItemUncheckedCreateInput, 'itemId'>), itemId } });
}

/** What is on each roll, what it came with, and when it was last measured. */
type Held = Map<string, { leftCm: number; lengthCm: number; countedAt: Date | null }>;

interface Found {
  ok: true;
  clothId: string;
  rolls: Part[];
  held: Held;
}
type NoRoll = { ok: false; reason: 'short'; roll: number; leftCm: number } | { ok: false; reason: 'longer'; roll: number; lengthCm: number };
type Taken = Found | { ok: false; reason: 'roll' } | NoRoll;

/**
 * Finds the rolls of a cut, and holds their cloth: they are all of one cloth, and each has what is taken,
 * unless it was measured since. `cut`: when it was cut, or the cut that is put right, which gives back
 * first what it took.
 */
async function findRolls(tx: TenantDb, from: readonly FromRoll[], cut: Date | readonly CutRoll[]): Promise<Taken> {
  if (!from.length || from.length > ROLLS_A_CUT || from.some((f) => !Number.isInteger(f.cm) || f.cm <= 0 || f.cm > ROLL_MAX_CM)) return { ok: false, reason: 'roll' };
  const wanted = await tx.stockRoll.findMany({ where: { number: { in: from.map((f) => f.number) } }, select: { id: true, number: true, clothId: true } });
  const clothId = wanted[0]?.clothId;
  if (!clothId || wanted.length !== from.length || wanted.some((r) => r.clothId !== clothId)) return { ok: false, reason: 'roll' };
  const said = from.map((f) => ({ ...f, id: wanted.find((r) => r.number === f.number)?.id ?? '' }));
  const before = cut instanceof Date ? [] : cut;
  const held = await holdRolls(tx, [...wanted.map((r) => ({ rollId: r.id, clothId })), ...before]);
  const was = before.flatMap(partsOf);
  const rolls = cut instanceof Date ? said.map((s) => ({ id: s.id, amount: s.cm, cutAt: cut })) : putRight(cut.map((c) => ({ id: c.rollId, lengths: c.lengths })), said);
  for (const { id, number, cm } of said) {
    const roll = held.get(id);
    if (!roll) return { ok: false, reason: 'roll' };
    const offIt = (parts: readonly Part[]) => parts.reduce((sum, p) => (p.id === id && !measuredSince(roll.countedAt, p.cutAt) ? sum + p.amount : sum), 0);
    const lacking = offIt(rolls) - offIt(was) - roll.leftCm;
    if (lacking > 0) return { ok: false, reason: 'short', roll: number, leftCm: cm - lacking };
    // Measured since, it can't lack anything; still, it never gave more than there was of it.
    const lengthCm = Math.max(roll.lengthCm, roll.leftCm);
    if (cm > lengthCm) return { ok: false, reason: 'longer', roll: number, lengthCm };
  }
  return { ok: true, clothId, rolls, held };
}

/** Holds the cloths of these rolls until the transaction ends, then reads the rolls. */
async function holdRolls(tx: TenantDb, rolls: readonly { rollId: string; clothId: string }[]): Promise<Held> {
  // Two cloths, when a cut moves from one to the other: always in the same order.
  for (const id of [...new Set(rolls.map((r) => r.clothId))].sort()) await lockCloth(tx, id);
  const held = await tx.stockRoll.findMany({ where: { id: { in: rolls.map((r) => r.rollId) } }, select: { id: true, leftCm: true, lengthCm: true, countedAt: true } });
  return new Map(held.map((r) => [r.id, r]));
}

/** Writes what comes off the rolls for a piece, and what goes back to them. */
async function moveCloth(tx: TenantDb, itemId: string, change: { back?: readonly Part[]; cut?: readonly Part[] }, held: Held, staffId: string | null, at: Date): Promise<void> {
  const written = await tx.stockMove.createManyAndReturn({
    data: movesOf(change, held).map((m) => ({ rollId: m.id, kind: m.kind, cm: m.amount, itemId: m.kind === 'count' ? null : itemId, staffId, at, cutAt: m.cutAt?.getTime() === at.getTime() ? null : m.cutAt })),
    select: { id: true, kind: true },
  });
  for (const m of written) if (m.kind === 'count') await emit(tx, 'stock.adjusted', m.id, at);
}

/** The first cut of a piece, made at `cutAt`: its cloth, its rolls and its supplies. */
async function writeCut(tx: TenantDb, piece: Piece, from: Found, cutAt: Date, staffId: string | null, at: Date): Promise<void> {
  await moveCloth(tx, piece.itemId, { cut: from.rolls }, from.held, staffId, at);
  await saveItem(tx, piece.itemId, { source: 'cloth', clothId: from.clothId, cutAt, unsaid: false, settledAt: null });
  await takeSupplies(tx, piece, cutAt, staffId, at);
}

/** More cloth cut now for a piece that was cut before: of the cloth it is known to be from, or false. */
async function writeMore(tx: TenantDb, piece: Piece, from: Found, staffId: string, now: Date): Promise<boolean> {
  if (piece.source.kind === 'cloth' && piece.source.clothId !== from.clothId) return false;
  await moveCloth(tx, piece.itemId, { cut: from.rolls }, from.held, staffId, now);
  // Nobody had said which: now it is known, though not from which roll the piece itself was cut.
  if (piece.source.kind === 'ask') await saveItem(tx, piece.itemId, { source: 'cloth', clothId: from.clothId });
  return true;
}

/* ---------- supplies ---------- */

/** Buttons, thread and the rest come off once for each thobe that is cut (decision 414), never below nothing. */
async function takeSupplies(tx: TenantDb, piece: Pick<Piece, 'itemId' | 'kind' | 'quantity'>, cutAt: Date, staffId: string | null, at: Date): Promise<void> {
  if (piece.kind !== 'thobe' && piece.kind !== 'kid_thobe') return;
  if ((await suppliesOf(tx, piece.itemId)).size) return;
  await tx.$queryRaw`SELECT id FROM stock_supplies WHERE active AND per_thobe > 0 ORDER BY id FOR UPDATE`;
  const all = await tx.stockSupply.findMany({ where: { active: true, perThobe: { gt: 0 }, leftQty: { gt: 0 } }, select: { id: true, perThobe: true, leftQty: true, countedAt: true, createdAt: true } });
  // What was counted since the cut, or typed for the first time, is without them already.
  const supplies = all.filter((s) => !measuredSince(s.countedAt ?? s.createdAt, cutAt));
  if (!supplies.length) return;
  await tx.stockSupplyMove.createMany({ data: supplies.map((s) => ({ supplyId: s.id, kind: 'cut', quantity: -Math.min(s.leftQty, s.perThobe * piece.quantity), itemId: piece.itemId, staffId, at })) });
}

/** What came off for a piece, by the supply. */
async function suppliesOf(tx: TenantDb, itemId: string): Promise<Map<string, number>> {
  const sums = await tx.stockSupplyMove.groupBy({ by: ['supplyId'], where: { itemId }, _sum: { quantity: true } });
  return new Map(sums.flatMap((s) => (s._sum.quantity ? [[s.supplyId, -s._sum.quantity]] : [])));
}

/** Gives a piece's supplies back; those counted since it was said to be cut stay as they were found. */
async function giveSuppliesBack(tx: TenantDb, itemId: string, cutAt: Date, staffId: string, at: Date): Promise<void> {
  const off = await suppliesOf(tx, itemId);
  if (!off.size) return;
  const ids = [...off.keys()];
  await tx.$queryRaw`SELECT id FROM stock_supplies WHERE id = ANY(${ids}::uuid[]) ORDER BY id FOR UPDATE`;
  const held = await tx.stockSupply.findMany({ where: { id: { in: ids } }, select: { id: true, countedAt: true } });
  const moves = movesOf({ back: [...off].map(([id, amount]) => ({ id, amount, cutAt })) }, new Map(held.map((s) => [s.id, s])));
  await tx.stockSupplyMove.createMany({ data: moves.map((m) => ({ supplyId: m.id, kind: m.kind, quantity: m.amount, itemId: m.kind === 'count' ? null : itemId, staffId, at })) });
}

/* ---------- from the stock's pages ---------- */

export type CutRefusal =
  /**
   * closed: the order was cancelled; cut: its cut is recorded already; notCut: it isn't, so there is
   * nothing to put right; own: it is made from the customer's cloth; same: nothing changed; started: it
   * has left the cutter's table; roll: no such roll, or rolls of two cloths
   */
  | { ok: false; reason: 'notFound' | 'closed' | 'cut' | 'notCut' | 'own' | 'same' | 'started' | 'roll' }
  /** short: the roll hasn't that much left; longer: it never was that long */
  | NoRoll;
type Cut = { ok: true; cm: number };
export type CutResult = Cut | CutRefusal | SavedBefore<Cut>;

/** A change to one piece's cut, with its order held. */
async function onPiece<R extends { ok: boolean }>(
  viewer: Viewer,
  itemId: string,
  send: Send | null,
  kind: string,
  change: (tx: TenantDb, piece: Piece, now: Date) => Promise<R>,
): Promise<R | { ok: false; reason: 'notFound' } | SavedBefore<Extract<R, { ok: true }>>> {
  assertKeepsStock(viewer);
  if (!isUuid(itemId)) return { ok: false, reason: 'notFound' };
  const now = new Date();
  return saveOnce(viewer.tenantId, send, `${kind}:${itemId}`, async (tx): Promise<R | { ok: false; reason: 'notFound' }> => {
    await assertModule(tx, 'stock', now);
    const piece = await heldPiece(tx, itemId);
    return piece ? change(tx, piece, now) : { ok: false, reason: 'notFound' };
  });
}

/** A piece read once its order is held, so that what is read stays true. */
export async function heldPiece(tx: TenantDb, itemId: string): Promise<Piece | null> {
  const of = await tx.orderItem.findUnique({ where: { id: itemId }, select: { orderId: true } });
  if (!of) return null;
  await lockOrder(tx, of.orderId);
  return loadPiece(tx, itemId);
}

/**
 * Records which rolls an order was cut from: as it is cut, or afterwards when Khayt couldn't tell. What
 * was measured since that cut has it already.
 */
export async function recordCut(viewer: Viewer, itemId: string, typed: readonly FromRoll[], send: Send | null = null): Promise<CutResult> {
  return onPiece(viewer, itemId, send, 'stock.cut', async (tx, piece, now): Promise<Cut | CutRefusal> => {
    if (piece.cancelled && uncut(piece)) return { ok: false, reason: 'closed' };
    if (piece.row?.cutAt) return { ok: false, reason: 'cut' };
    // What the customer brought is written under the order: someone has to say first that it isn't made from it.
    if (piece.source.kind === 'own') return { ok: false, reason: 'own' };
    const cutAt = uncut(piece) ? now : ((await cutTimes(tx, [itemId])).get(itemId) ?? now);
    const from = await findRolls(tx, joined(typed), cutAt);
    if (!from.ok) return from;
    // More cloth was recorded for it before its own cut: both are of one cloth.
    const [more] = (await cutsOf(tx, [itemId])).get(itemId) ?? [];
    if (more && more.clothId !== from.clothId) return { ok: false, reason: 'roll' };
    await writeCut(tx, piece, from, cutAt, viewer.staffId, now);
    return { ok: true, cm: total(typed) };
  });
}

/** Puts a wrong cut right: what was taken goes back to its rolls, and comes off the ones said now. */
export async function correctCut(viewer: Viewer, itemId: string, typed: readonly FromRoll[], send: Send | null = null): Promise<CutResult> {
  return onPiece(viewer, itemId, send, 'stock.correct', async (tx, piece, now): Promise<Cut | CutRefusal> => {
    const before = (await cutsOf(tx, [itemId])).get(itemId) ?? [];
    if (!before.length) return { ok: false, reason: 'notCut' };
    const said = joined(typed);
    if (said.length === before.length && said.every((s) => before.some((b) => b.number === s.number && b.cm === s.cm))) return { ok: false, reason: 'same' };
    const from = await findRolls(tx, said, before);
    if (!from.ok) return from;
    // What was right keeps its movements.
    const was = before.flatMap(partsOf);
    const without = (parts: readonly Part[], others: readonly Part[]) => parts.filter((p) => !others.some((o) => o.id === p.id && o.amount === p.amount && o.cutAt.getTime() === p.cutAt.getTime()));
    await moveCloth(tx, itemId, { back: without(was, from.rolls), cut: without(from.rolls, was) }, from.held, viewer.staffId, now);
    await saveItem(tx, itemId, { source: 'cloth', clothId: from.clothId });
    const list = (rolls: readonly FromRoll[]) => rolls.map(({ number, cm }) => ({ number, cm }));
    await audit(tx, { actorId: viewer.staffId, action: 'stock.cut_corrected', entity: 'order', entityId: piece.orderId, before: { rolls: list(before) }, after: { number: piece.number, rolls: list(said) } });
    return { ok: true, cm: total(said) };
  });
}

/** More cloth cut for an order that was cut already: a sleeve made again, say. It is added to what it took. */
export async function cutMore(viewer: Viewer, itemId: string, typed: readonly FromRoll[], send: Send | null = null): Promise<CutResult> {
  return onPiece(viewer, itemId, send, 'stock.more', async (tx, piece, now): Promise<Cut | CutRefusal> => {
    if (piece.source.kind === 'own') return { ok: false, reason: 'own' };
    if (piece.source.kind === 'none' || (uncut(piece) && !piece.row?.cutAt)) return { ok: false, reason: 'notCut' };
    const from = await findRolls(tx, joined(typed), now);
    if (!from.ok) return from;
    return (await writeMore(tx, piece, from, viewer.staffId, now)) ? { ok: true, cm: total(typed) } : { ok: false, reason: 'roll' };
  });
}

/** The cut was recorded before it was made: the cloth and the supplies go back, and the order waits in its turn again. */
export async function takeCutBack(viewer: Viewer, itemId: string, send: Send | null = null): Promise<CutResult> {
  return onPiece(viewer, itemId, send, 'stock.back', async (tx, piece, now): Promise<Cut | CutRefusal> => {
    // Once it has left the table it was cut: only which rolls it came from can be put right.
    if (!uncut(piece)) return { ok: false, reason: 'started' };
    const before = (await cutsOf(tx, [itemId])).get(itemId) ?? [];
    if (!before.length) return { ok: false, reason: 'notCut' };
    await moveCloth(tx, itemId, { back: before.flatMap(partsOf) }, await holdRolls(tx, before), viewer.staffId, now);
    await giveSuppliesBack(tx, itemId, piece.row?.cutAt ?? now, viewer.staffId, now);
    // Finished a second time, the cutting says nothing to the modules: it is asked for then, if nobody records it.
    await saveItem(tx, itemId, { cutAt: null, unsaid: true, settledAt: null });
    await audit(tx, { actorId: viewer.staffId, action: 'stock.cut_undone', entity: 'order', entityId: piece.orderId, before: { rolls: before.map(({ number, cm }) => ({ number, cm })) }, after: { number: piece.number } });
    return { ok: true, cm: total(before) };
  });
}

/**
 * Nobody can say from which roll a piece was cut, or it was none of them: it isn't asked for any more,
 * and the rolls stay as they are until they are counted (decision 428).
 */
export async function letCutGo(viewer: Viewer, itemId: string, send: Send | null = null): Promise<{ ok: true } | { ok: false; reason: 'notFound' | 'notCut' } | SavedBefore<{ ok: true }>> {
  return onPiece(viewer, itemId, send, 'stock.let-go', async (tx, piece, now): Promise<{ ok: true } | { ok: false; reason: 'notCut' }> => {
    if (!(await unsaidCuts(tx, [itemId])).length) return { ok: false, reason: 'notCut' };
    await saveItem(tx, itemId, { unsaid: false, settledAt: now });
    await audit(tx, { actorId: viewer.staffId, action: 'stock.cut_let_go', entity: 'order', entityId: piece.orderId, after: { number: piece.number } });
    return { ok: true };
  });
}

/* ---------- from the workshop ---------- */

/**
 * The cutter finished: the rolls their card showed are recorded. When one of them changed meanwhile
 * nothing is, and the finished stage asks (noteCut). Only a roll they named themselves can be refused:
 * nothing of the stock's keeps a piece on the table (decision 410). For a piece that was cut before, a
 * roll they name is more cloth. The caller holds the order.
 */
export async function cutterDone(tx: TenantDb, itemId: string, says: CutterSays, staffId: string, now: Date): Promise<{ ok: true } | CutterRefusal> {
  const piece = await loadPiece(tx, itemId);
  if (!piece || piece.source.kind === 'own' || piece.source.kind === 'none') return { ok: true };
  const named = says.roll.trim() !== '' || says.metres.trim() !== '';
  const cutBefore = piece.again || !!piece.row?.cutAt;
  if (!named) {
    const shown = cutBefore ? null : readSaid(says.said);
    const from = shown && (await findRolls(tx, shown, now));
    if (from?.ok) await writeCut(tx, piece, from, now, staffId, now);
    return { ok: true };
  }
  const number = /^[1-9]\d{0,8}$/.test(says.roll.trim()) ? Number(says.roll.trim()) : null;
  if (!number) return { ok: false, field: 'roll', reason: says.roll.trim() ? 'invalid' : 'required' };
  const cm = parseMetres(says.metres);
  if (!cm || cm > ROLL_MAX_CM) return { ok: false, field: 'metres', reason: says.metres.trim() ? 'invalid' : 'required' };
  const from = await findRolls(tx, [{ number, cm }], now);
  if (!from.ok) return from.reason === 'short' ? { ok: false, field: 'metres', reason: 'short', leftCm: from.leftCm } : { ok: false, field: 'roll', reason: 'invalid' };
  if (!cutBefore) await writeCut(tx, piece, from, now, staffId, now);
  else if (!(await writeMore(tx, piece, from, staffId, now))) return { ok: false, field: 'roll', reason: 'invalid' };
  return { ok: true };
}

/**
 * A piece's cutting was finished: what wasn't recorded as it was cut is taken from the plan of this
 * moment; when it can't be told, the order waits for someone to say (decision 411). The hand-over can
 * come late, after a stopped worker or a plan without the stock: the plan of now is then no longer that
 * of the cut, and what was measured meanwhile has it already.
 */
export async function noteCut(tx: TenantDb, orderEventId: string): Promise<void> {
  const done = await tx.orderEvent.findUnique({ where: { id: orderEventId }, select: { itemId: true, stage: true, at: true, staffId: true } });
  if (!done?.itemId || done.stage !== 'cut') return;
  const piece = await heldPiece(tx, done.itemId);
  const now = new Date();
  if (!piece || piece.row?.cutAt) return;
  const fromShop = piece.source.kind === 'cloth' || piece.source.kind === 'ask';
  // Moved back to the table since: finished a second time it says nothing to the modules, so it is asked for then.
  if (uncut(piece)) return fromShop && piece.pieceCm !== null ? saveItem(tx, piece.itemId, { unsaid: true }) : undefined;
  const cutAt = (await cutTimes(tx, [piece.itemId])).get(piece.itemId) ?? done.at;
  if (fromShop && piece.pieceCm !== null) {
    const { plans, cloths } = await loadShelf(tx, piece.itemId);
    const plan = plans.get(piece.itemId);
    const from = plan && !plan.missing && planStands(cutAt, now) ? await findRolls(tx, joined(plan.cuts), cutAt) : null;
    if (from?.ok && !(await measuredCloth(tx, from.clothId, cutAt))) return writeCut(tx, piece, from, cutAt, done.staffId, now);
    // A shop that has no cloth in Khayt yet isn't asked about any.
    if (cloths.some((c) => c.active || c.rolls.length)) {
      await saveItem(tx, piece.itemId, { unsaid: true });
      await settle(tx, now, [piece.itemId]);
    }
  }
  await takeSupplies(tx, piece, cutAt, done.staffId, now);
}

/** One of its rolls was measured since: the plan of now can name another than the one the piece came off. */
async function measuredCloth(tx: TenantDb, clothId: string, since: Date): Promise<boolean> {
  return (await tx.stockRoll.findFirst({ where: { clothId, countedAt: { gte: since } }, select: { id: true } })) !== null;
}
