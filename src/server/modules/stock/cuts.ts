import 'server-only';
import { parseMetres, ROLL_MAX_CM } from '@/domain/modules/stock/amounts';
import { joined, readSaid, ROLLS_A_CUT, type FromRoll } from '@/domain/modules/stock/said';
import type { Prisma } from '@/generated/prisma/client';
import { audit } from '../../audit';
import { isUuid } from '../../ids';
import { lockOrder } from '../../locks';
import { saveOnce, type SavedBefore, type Send } from '../../once';
import type { Viewer } from '../../permissions';
import type { TenantDb } from '../../tenant';
import { assertModule } from '../gate';
import type { CutterRefusal, CutterSays } from '../registry';
import { assertKeepsStock } from './access';
import { loadPiece, loadShelf, lockCloth, waits, type Piece } from './shelf';

/*
 * The cuts (decisions 409 to 411): which rolls an order was cut from, recorded once, put right when it
 * was wrong, and more cloth cut for the same order. What is left on a roll changes only by the
 * movements written here (the database's own rule). Always in this order: the order's row, the cloth,
 * the supplies.
 */

/** What an order's piece was cut from, all its movements added up. */
export interface CutRoll extends FromRoll {
  rollId: string;
  clothId: string;
  lot: string | null;
}

/** By the piece; one that nothing was cut for isn't there. */
export async function cutsOf(tx: TenantDb, itemIds: readonly string[]): Promise<Map<string, CutRoll[]>> {
  const cuts = new Map<string, CutRoll[]>();
  if (!itemIds.length) return cuts;
  const sums = await tx.stockMove.groupBy({ by: ['itemId', 'rollId'], where: { itemId: { in: [...itemIds] } }, _sum: { cm: true } });
  const rolls = await tx.stockRoll.findMany({ where: { id: { in: sums.map((s) => s.rollId) } }, orderBy: { number: 'asc' }, select: { id: true, number: true, lot: true, clothId: true } });
  for (const r of rolls) {
    for (const s of sums) {
      const cm = -(s._sum.cm ?? 0);
      if (s.rollId === r.id && s.itemId && cm > 0) cuts.set(s.itemId, [...(cuts.get(s.itemId) ?? []), { rollId: r.id, number: r.number, clothId: r.clothId, lot: r.lot, cm }]);
    }
  }
  return cuts;
}

/** Writes what the stock knows of a piece. The caller holds its order, so nobody writes the same row. */
export async function saveItem(tx: TenantDb, itemId: string, data: Omit<Prisma.StockItemUncheckedUpdateInput, 'itemId' | 'tenantId'>): Promise<void> {
  const { count } = await tx.stockItem.updateMany({ where: { itemId }, data });
  if (!count) await tx.stockItem.create({ data: { ...(data as Omit<Prisma.StockItemUncheckedCreateInput, 'itemId'>), itemId } });
}

interface Found {
  ok: true;
  clothId: string;
  rolls: { rollId: string; cm: number }[];
}
type Taken = Found | { ok: false; reason: 'roll' } | { ok: false; reason: 'short'; roll: number; leftCm: number };

/**
 * Finds the rolls of a cut and holds their cloth: they are all of one cloth, and each has what is taken.
 * `back`: what a wrong cut gives back to them first.
 */
async function findRolls(tx: TenantDb, from: readonly FromRoll[], back: readonly CutRoll[] = []): Promise<Taken> {
  if (!from.length || from.length > ROLLS_A_CUT || from.some((f) => !Number.isInteger(f.cm) || f.cm <= 0 || f.cm > ROLL_MAX_CM)) return { ok: false, reason: 'roll' };
  const wanted = await tx.stockRoll.findMany({ where: { number: { in: from.map((f) => f.number) } }, select: { clothId: true } });
  const clothId = wanted[0]?.clothId;
  if (!clothId || wanted.length !== from.length || wanted.some((r) => r.clothId !== clothId)) return { ok: false, reason: 'roll' };
  // Two cloths, when a cut moves from one to the other: always in the same order.
  for (const id of [...new Set([clothId, ...back.map((b) => b.clothId)])].sort()) await lockCloth(tx, id);
  const rolls = await tx.stockRoll.findMany({ where: { number: { in: from.map((f) => f.number) } }, select: { id: true, number: true, leftCm: true } });
  const found: { rollId: string; cm: number }[] = [];
  for (const f of from) {
    const roll = rolls.find((r) => r.number === f.number);
    if (!roll) return { ok: false, reason: 'roll' };
    const leftCm = roll.leftCm + (back.find((b) => b.rollId === roll.id)?.cm ?? 0);
    if (leftCm < f.cm) return { ok: false, reason: 'short', roll: f.number, leftCm };
    found.push({ rollId: roll.id, cm: f.cm });
  }
  return { ok: true, clothId, rolls: found };
}

async function moveCut(tx: TenantDb, itemId: string, rolls: readonly { rollId: string; cm: number }[], staffId: string | null, at: Date): Promise<void> {
  await tx.stockMove.createMany({ data: rolls.map((r) => ({ rollId: r.rollId, kind: 'cut', cm: -r.cm, itemId, staffId, at })) });
}

/** The first cut of a piece: its cloth, its rolls and its supplies. */
async function writeCut(tx: TenantDb, piece: Piece, from: Found, staffId: string | null, at: Date): Promise<void> {
  await moveCut(tx, piece.itemId, from.rolls, staffId, at);
  await saveItem(tx, piece.itemId, { source: 'cloth', clothId: from.clothId, cutAt: at, unsaid: false });
  await takeSupplies(tx, piece, staffId, at);
}

/* ---------- supplies ---------- */

/** Buttons, thread and the rest come off once for each thobe that is cut (decision 414), never below nothing. */
async function takeSupplies(tx: TenantDb, piece: Pick<Piece, 'itemId' | 'kind' | 'quantity'>, staffId: string | null, at: Date): Promise<void> {
  if (piece.kind !== 'thobe' && piece.kind !== 'kid_thobe') return;
  if ((await suppliesOf(tx, piece.itemId)).size) return;
  await tx.$queryRaw`SELECT id FROM stock_supplies WHERE active AND per_thobe > 0 ORDER BY id FOR UPDATE`;
  const supplies = await tx.stockSupply.findMany({ where: { active: true, perThobe: { gt: 0 }, leftQty: { gt: 0 } }, select: { id: true, perThobe: true, leftQty: true } });
  if (!supplies.length) return;
  await tx.stockSupplyMove.createMany({ data: supplies.map((s) => ({ supplyId: s.id, kind: 'cut', quantity: -Math.min(s.leftQty, s.perThobe * piece.quantity), itemId: piece.itemId, staffId, at })) });
}

/** What came off for a piece, by the supply. */
async function suppliesOf(tx: TenantDb, itemId: string): Promise<Map<string, number>> {
  const sums = await tx.stockSupplyMove.groupBy({ by: ['supplyId'], where: { itemId }, _sum: { quantity: true } });
  return new Map(sums.flatMap((s) => (s._sum.quantity ? [[s.supplyId, -s._sum.quantity]] : [])));
}

async function giveSuppliesBack(tx: TenantDb, itemId: string, staffId: string, at: Date): Promise<void> {
  const off = await suppliesOf(tx, itemId);
  if (off.size) await tx.stockSupplyMove.createMany({ data: [...off].map(([supplyId, quantity]) => ({ supplyId, kind: 'back', quantity, itemId, staffId, at })) });
}

/* ---------- from the stock's pages ---------- */

export type CutRefusal =
  /**
   * closed: the order was cancelled; cut: its cut is recorded already; notCut: it isn't, so there is
   * nothing to put right; own: it is made from the customer's cloth; same: nothing changed; started: it
   * has left the cutter's table; roll: no such roll, or rolls of two cloths
   */
  | { ok: false; reason: 'notFound' | 'closed' | 'cut' | 'notCut' | 'own' | 'same' | 'started' | 'roll' }
  /** The roll hasn't that much left */
  | { ok: false; reason: 'short'; roll: number; leftCm: number };
type Cut = { ok: true; cm: number };
export type CutResult = Cut | CutRefusal | SavedBefore<Cut>;

const total = (rolls: readonly { cm: number }[]) => rolls.reduce((sum, r) => sum + r.cm, 0);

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

/** Records which rolls an order was cut from: as it is cut, or afterwards when Khayt couldn't tell. */
export async function recordCut(viewer: Viewer, itemId: string, typed: readonly FromRoll[], send: Send | null = null): Promise<CutResult> {
  return onPiece(viewer, itemId, send, 'stock.cut', async (tx, piece, now): Promise<Cut | CutRefusal> => {
    if (piece.cancelled) return { ok: false, reason: 'closed' };
    if (piece.row?.cutAt) return { ok: false, reason: 'cut' };
    // What the customer brought is written under the order: someone has to say first that it isn't made from it.
    if (piece.source.kind === 'own') return { ok: false, reason: 'own' };
    const from = await findRolls(tx, joined(typed));
    if (!from.ok) return from;
    await writeCut(tx, piece, from, viewer.staffId, now);
    return { ok: true, cm: total(from.rolls) };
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
    await tx.stockMove.createMany({ data: before.map((b) => ({ rollId: b.rollId, kind: 'back', cm: b.cm, itemId, staffId: viewer.staffId, at: now })) });
    await moveCut(tx, itemId, from.rolls, viewer.staffId, now);
    await saveItem(tx, itemId, { source: 'cloth', clothId: from.clothId });
    const list = (rolls: readonly FromRoll[]) => rolls.map(({ number, cm }) => ({ number, cm }));
    await audit(tx, { actorId: viewer.staffId, action: 'stock.cut_corrected', entity: 'order', entityId: piece.orderId, before: { rolls: list(before) }, after: { number: piece.number, rolls: list(said) } });
    return { ok: true, cm: total(from.rolls) };
  });
}

/** More cloth cut for an order that was cut already: a sleeve made again, say. It is added to what it took. */
export async function cutMore(viewer: Viewer, itemId: string, typed: readonly FromRoll[], send: Send | null = null): Promise<CutResult> {
  return onPiece(viewer, itemId, send, 'stock.more', async (tx, piece, now): Promise<Cut | CutRefusal> => {
    if (!piece.row?.cutAt) return { ok: false, reason: 'notCut' };
    const from = await findRolls(tx, joined(typed));
    if (!from.ok) return from;
    if (from.clothId !== piece.row.clothId) return { ok: false, reason: 'roll' };
    await moveCut(tx, itemId, from.rolls, viewer.staffId, now);
    return { ok: true, cm: total(from.rolls) };
  });
}

/** The cut was recorded before it was made: the cloth and the supplies go back, and the order waits in its turn again. */
export async function takeCutBack(viewer: Viewer, itemId: string, send: Send | null = null): Promise<CutResult> {
  return onPiece(viewer, itemId, send, 'stock.back', async (tx, piece, now): Promise<Cut | CutRefusal> => {
    // Once it has left the table it was cut: only which rolls it came from can be put right.
    if (!piece.cancelled && piece.stage !== 'new' && piece.stage !== 'cut') return { ok: false, reason: 'started' };
    const before = (await cutsOf(tx, [itemId])).get(itemId) ?? [];
    if (!before.length) return { ok: false, reason: 'notCut' };
    for (const id of [...new Set(before.map((b) => b.clothId))].sort()) await lockCloth(tx, id);
    await tx.stockMove.createMany({ data: before.map((b) => ({ rollId: b.rollId, kind: 'back', cm: b.cm, itemId, staffId: viewer.staffId, at: now })) });
    await giveSuppliesBack(tx, itemId, viewer.staffId, now);
    // Finished a second time, the cutting says nothing to the modules: it is asked for then, if nobody records it.
    await saveItem(tx, itemId, { cutAt: null, unsaid: true });
    await audit(tx, { actorId: viewer.staffId, action: 'stock.cut_undone', entity: 'order', entityId: piece.orderId, before: { rolls: before.map(({ number, cm }) => ({ number, cm })) }, after: { number: piece.number } });
    return { ok: true, cm: total(before) };
  });
}

/* ---------- from the workshop ---------- */

/**
 * The cutter finished: the rolls their card showed are recorded. When one of them changed meanwhile
 * nothing is, and the finished stage asks (noteCut). Only a roll they named themselves can be refused:
 * nothing of the stock's keeps a piece on the table (decision 410). For a piece whose cut is recorded
 * already, a roll they name is more cloth. The caller holds the order.
 */
export async function cutterDone(tx: TenantDb, itemId: string, says: CutterSays, staffId: string, now: Date): Promise<{ ok: true } | CutterRefusal> {
  const piece = await loadPiece(tx, itemId);
  if (!piece || piece.source.kind === 'own' || piece.source.kind === 'none') return { ok: true };
  const named = says.roll.trim() !== '' || says.metres.trim() !== '';
  const cut = !!piece.row?.cutAt;
  if (!named) {
    const shown = cut ? null : readSaid(says.said);
    const from = shown && (await findRolls(tx, shown));
    if (from?.ok) await writeCut(tx, piece, from, staffId, now);
    return { ok: true };
  }
  const number = /^[1-9]\d{0,8}$/.test(says.roll.trim()) ? Number(says.roll.trim()) : null;
  if (!number) return { ok: false, field: 'roll', reason: says.roll.trim() ? 'invalid' : 'required' };
  const cm = parseMetres(says.metres);
  if (!cm || cm > ROLL_MAX_CM) return { ok: false, field: 'metres', reason: says.metres.trim() ? 'invalid' : 'required' };
  const from = await findRolls(tx, [{ number, cm }]);
  if (!from.ok) return from.reason === 'short' ? { ok: false, field: 'metres', reason: 'short', leftCm: from.leftCm } : { ok: false, field: 'roll', reason: 'invalid' };
  if (cut && from.clothId !== piece.row?.clothId) return { ok: false, field: 'roll', reason: 'invalid' };
  if (cut) await moveCut(tx, itemId, from.rolls, staffId, now);
  else await writeCut(tx, piece, from, staffId, now);
  return { ok: true };
}

/**
 * A piece's cutting was finished: what wasn't recorded as it was cut is taken from the plan of this
 * moment; when it can't be told, the order waits for someone to say (decision 411).
 */
export async function noteCut(tx: TenantDb, orderEventId: string): Promise<void> {
  const done = await tx.orderEvent.findUnique({ where: { id: orderEventId }, select: { itemId: true, stage: true, at: true, staffId: true } });
  if (!done?.itemId || done.stage !== 'cut') return;
  const piece = await heldPiece(tx, done.itemId);
  if (!piece || piece.row?.cutAt) return;
  const fromShop = piece.source.kind === 'cloth' || piece.source.kind === 'ask';
  // Back on the table since: finished a second time it says nothing to the modules, so it is asked for then.
  if (waits(piece)) return fromShop && piece.pieceCm !== null ? saveItem(tx, piece.itemId, { unsaid: true }) : undefined;
  if (fromShop && piece.pieceCm !== null) {
    const { plans, cloths } = await loadShelf(tx, piece.itemId);
    const plan = plans.get(piece.itemId);
    const from = plan && !plan.missing ? await findRolls(tx, joined(plan.cuts)) : null;
    if (from?.ok) return writeCut(tx, piece, from, done.staffId, done.at);
    // A shop that has no cloth in Khayt yet isn't asked about any.
    if (cloths.some((c) => c.active || c.rolls.length)) await saveItem(tx, piece.itemId, { unsaid: true });
  }
  await takeSupplies(tx, piece, done.staffId, done.at);
}
