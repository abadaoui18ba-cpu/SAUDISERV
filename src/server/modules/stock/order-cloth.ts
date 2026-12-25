import 'server-only';
import { parseMetres, PIECE_MAX_CM, ROLL_MAX_CM } from '@/domain/modules/stock/amounts';
import { matchesOf, sourceOf } from '@/domain/modules/stock/cloth';
import { measuredSince } from '@/domain/modules/stock/counted';
import { pieceCm } from '@/domain/modules/stock/need';
import { makes, makesInOneLot } from '@/domain/modules/stock/plan';
import { writeSaid, type FromRoll } from '@/domain/modules/stock/said';
import { OWN_CLOTH_MAX } from '@/domain/order';
import { audit } from '../../audit';
import { isUuid } from '../../ids';
import type { Viewer } from '../../permissions';
import { withTenant, type TenantDb } from '../../tenant';
import { assertModule } from '../gate';
import type { ClothChoice, ClothOffer, ClothProblem, ClothRead, PieceCloth, PieceKept, PieceToCut } from '../registry';
import { assertChoosesCloth } from './access';
import { cutsOf, heldPiece, saveItem, type CutRoll } from './cuts';
import { loadPieces, loadShelf, uncut, waits, type Piece, type Shelf, type ShelfCloth } from './shelf';
import { cutTimes, unsaidCuts } from './unsaid';

/*
 * What an order is made from (decisions 408 and 413): chosen as it is taken, changed until it is cut;
 * and the cloth a customer brought, with what went back to them.
 */

/* ---------- as an order is taken ---------- */

function offerOf(shelf: Shelf, piece: PieceToCut): ClothOffer | null {
  const cm = pieceCm(shelf.needs.get(piece.garmentTypeId), piece.lengthMm);
  const offered = shelf.cloths.filter((c) => c.active);
  if (cm === null || !offered.length) return null;
  const fitting = new Set(matchesOf(piece.design, offered).map((c) => c.id));
  const source = sourceOf(null, [...fitting].map((id) => ({ id })));
  return {
    pieceCm: cm,
    cloths: offered
      .map((c) => ({ id: c.id, nameAr: c.nameAr, nameEn: c.nameEn, fits: fitting.has(c.id), freeCm: c.standing.freeCm, makes: makes(c.standing.free, cm), inOneLot: makesInOneLot(c.standing.free, cm) }))
      .sort((a, b) => Number(b.fits) - Number(a.fits)),
    // A piece put right may take no cloth at all: someone says.
    first: source.kind === 'cloth' && !piece.rework ? source.clothId : null,
  };
}

/** The cloths each of these pieces may be ordered in; null where the stock has nothing to ask. */
export async function clothOffers(tx: TenantDb, pieces: readonly PieceToCut[]): Promise<(ClothOffer | null)[]> {
  if (!pieces.length) return [];
  const shelf = await loadShelf(tx);
  return pieces.map((p) => offerOf(shelf, p));
}

interface Chosen {
  source: 'cloth' | 'own' | 'none';
  clothId: string | null;
  ownWhat: string | null;
  ownCm: number | null;
}

/** What was chosen, read: `offered` are the cloths it may name. */
function readChoice(choice: ClothChoice, offered: readonly string[]): { ok: true; chosen: Chosen } | Extract<ClothRead, { ok: false }> {
  const problems: Partial<Record<'cloth' | 'ownWhat' | 'ownMetres', ClothProblem>> = {};
  if (choice.from === 'own') {
    const what = choice.ownWhat.replace(/\s+/g, ' ').trim();
    if (!what) problems.ownWhat = 'required';
    else if (what.length > OWN_CLOTH_MAX) problems.ownWhat = 'tooLong';
    const cm = parseMetres(choice.ownMetres);
    if (!cm || cm > ROLL_MAX_CM) problems.ownMetres = choice.ownMetres.trim() ? 'invalid' : 'required';
    return Object.keys(problems).length ? { ok: false, problems } : { ok: true, chosen: { source: 'own', clothId: null, ownWhat: what, ownCm: cm } };
  }
  if (choice.from === 'none') return { ok: true, chosen: { source: 'none', clothId: null, ownWhat: null, ownCm: null } };
  if (!offered.includes(choice.from)) return { ok: false, problems: { cloth: choice.from ? 'invalid' : 'required' } };
  return { ok: true, chosen: { source: 'cloth', clothId: choice.from, ownWhat: null, ownCm: null } };
}

/** The order form's choice for a piece: what is wrong with it, or how to keep it once the order is there. Null when the stock asks nothing of this piece. */
export async function readCloth(tx: TenantDb, piece: PieceToCut, choice: ClothChoice): Promise<ClothRead | null> {
  const offer = offerOf(await loadShelf(tx), piece);
  if (!offer) return null;
  const read = readChoice(choice, offer.cloths.map((c) => c.id));
  if (!read.ok) return read;
  return { ok: true, keep: (itemId) => saveItem(tx, itemId, { ...read.chosen, ownAt: read.chosen.source === 'own' ? new Date() : null }) };
}

/* ---------- what is known of it afterwards ---------- */

export type ClothState = PieceCloth['state'];

/** `unsaid`: somebody has to say from which roll it was cut. */
function stateOf(piece: Piece, plan: { missing: number } | undefined, cut: readonly CutRoll[], unsaid: boolean): ClothState | null {
  if (piece.source.kind === 'own' || piece.source.kind === 'none') return piece.source.kind;
  if (unsaid) return 'unsaid';
  if (cut.length) return 'cut';
  if (piece.pieceCm === null) return null;
  if (waits(piece)) return piece.source.kind === 'ask' ? 'ask' : plan?.missing ? 'short' : 'held';
  // With the cutter again, for more cloth. Any other was cut before the stock could follow it, or a count has it: there is nothing to say.
  return piece.again && piece.stage === 'cut' && !piece.cancelled ? 'cut' : null;
}

/** Those of these pieces whose roll somebody has to say, with when they were cut. */
async function unsaidOf(tx: TenantDb, pieces: readonly Piece[]): Promise<Map<string, Date>> {
  const asked = await unsaidCuts(tx, pieces.filter((p) => !uncut(p) && !p.row?.cutAt).map((p) => p.itemId));
  return new Map(asked.map((u) => [u.piece.itemId, u.at]));
}

const lotsOf = (rolls: readonly { number: number; lot: string | null }[]): number => new Set(rolls.map((r) => r.lot ?? `roll ${r.number}`)).size;

function factsOf(piece: Piece, shelf: Pick<Shelf, 'cloths' | 'plans'>, cut: readonly CutRoll[], unsaid: boolean): PieceCloth | null {
  const plan = shelf.plans.get(piece.itemId);
  const state = stateOf(piece, plan, cut, unsaid);
  if (!state) return null;
  const clothId = cut[0]?.clothId ?? (piece.source.kind === 'cloth' ? piece.source.clothId : null);
  const cloth = shelf.cloths.find((c) => c.id === clothId) ?? null;
  const wasCut = state === 'cut' || state === 'unsaid';
  const rolls = (wasCut ? cut : (plan?.cuts ?? [])).map((r) => ({ number: r.number, lot: r.lot, cm: r.cm }));
  const rollsOf = (c: ShelfCloth) => c.rolls.map((r) => ({ number: r.number, lot: r.lot, cm: r.cm, nameAr: c.nameAr, nameEn: c.nameEn }));
  return {
    itemId: piece.itemId,
    state,
    cloth: cloth && { nameAr: cloth.nameAr, nameEn: cloth.nameEn },
    cm: state === 'cut' ? cut.reduce((sum, r) => sum + r.cm, 0) || null : piece.pieceCm === null ? null : piece.pieceCm * piece.quantity,
    rolls,
    lots: lotsOf(rolls),
    missing: plan?.missing ?? 0,
    own: piece.source.kind === 'own' && piece.row?.ownWhat && piece.row.ownCm !== null ? { what: piece.row.ownWhat, cm: piece.row.ownCm, backCm: piece.row.backCm } : null,
    others: state === 'own' || state === 'none' ? [] : shelf.cloths.filter((c) => !cloth || c.id === cloth.id).flatMap(rollsOf),
    // Only a plan that carries the whole order: of a part, nobody could tell where the rest came from.
    said: state === 'held' ? writeSaid(rolls) : '',
  };
}

/** What the stock knows of these pieces: for the order's page and the cutter's card. */
export async function clothOf(tx: TenantDb, itemIds: readonly string[]): Promise<Map<string, PieceCloth>> {
  if (!itemIds.length) return new Map();
  const pieces = await loadPieces(tx, { id: { in: [...itemIds] } });
  if (!pieces.length) return new Map();
  const shelf = await loadShelf(tx);
  const cuts = await cutsOf(tx, itemIds);
  const unsaid = await unsaidOf(tx, pieces);
  return new Map(pieces.flatMap((p) => {
    const facts = factsOf(p, shelf, cuts.get(p.itemId) ?? [], unsaid.has(p.itemId));
    return facts ? [[p.itemId, facts] as const] : [];
  }));
}

/* ---------- an order's page in the stock ---------- */

export interface OrderPiece {
  itemId: string;
  number: number;
  nameAr: string;
  nameEn: string | null;
  who: string;
  quantity: number;
  promisedOn: string;
  cancelled: boolean;
  /** Null: the stock has nothing of it, because the shop hasn't said what such a piece takes, or it was cut before */
  facts: PieceCloth | null;
  pieceCm: number | null;
  /** Typed for this order alone */
  ownPieceCm: number | null;
  /** The shop's own figure for such a garment */
  usualCm: number | null;
  /** The cloth it is made from while it isn't cut, or was cut from */
  clothId: string | null;
  /** Not cut yet: its cloth can still be changed */
  open: boolean;
  /** Its cut was recorded before it left the cutter's table: it can be taken back */
  early: boolean;
  /** Its first cut is recorded; when it isn't, what the facts name was cut for it later */
  known: boolean;
  /** It isn't recorded, and nobody has to say it any more (decision 428) */
  settled: boolean;
  /** The finished rolls it may have been cut from all the same: they were measured since */
  finished: RollOn[];
  /** What its rolls get back of its cut when that is put right: nothing of what was cut before their last measure */
  gives: FromRoll[];
}

/** A roll that a cut may name, with its cloth. */
export interface RollOn {
  number: number;
  lot: string | null;
  cm: number;
  clothId: string;
  nameAr: string;
  nameEn: string | null;
}

export interface OrderClothPage {
  pieces: OrderPiece[];
  /** The cloths it may be made from, and the rolls a cut may name */
  cloths: { id: string; nameAr: string; nameEn: string | null; freeCm: number }[];
  rolls: RollOn[];
}

/** The rolls with nothing left that were measured since the first of these cuts: one of them may be where it was cut from, though no movement says so. */
async function finishedSince(tx: TenantDb, cutAt: readonly Date[]): Promise<(RollOn & { countedAt: Date | null })[]> {
  if (!cutAt.length) return [];
  const rolls = await tx.stockRoll.findMany({
    where: { leftCm: 0, countedAt: { gte: new Date(Math.min(...cutAt.map((d) => d.getTime()))) } }, orderBy: { number: 'asc' },
    select: { number: true, lot: true, clothId: true, countedAt: true, cloth: { select: { nameAr: true, nameEn: true } } },
  });
  return rolls.map(({ cloth, ...r }) => ({ ...r, ...cloth, cm: 0 }));
}

/** An order in the stock, by its number; null when it isn't one, or takes no cloth. */
export async function orderClothPage(viewer: Viewer, number: number): Promise<OrderClothPage | null> {
  assertChoosesCloth(viewer);
  return withTenant(viewer.tenantId, async (tx) => {
    await assertModule(tx, 'stock');
    const pieces = await loadPieces(tx, { order: { number } });
    if (!pieces.length) return null;
    const shelf = await loadShelf(tx);
    const cuts = await cutsOf(tx, pieces.map((p) => p.itemId));
    const unsaid = await unsaidOf(tx, pieces);
    const times = await cutTimes(tx, pieces.filter((p) => !uncut(p)).map((p) => p.itemId));
    const cutAtOf = (p: Piece): Date | null => p.row?.cutAt ?? times.get(p.itemId) ?? null;
    const finished = await finishedSince(tx, pieces.flatMap((p) => cutAtOf(p) ?? []));
    const measured = await tx.stockRoll.findMany({ where: { id: { in: [...cuts.values()].flat().map((r) => r.rollId) } }, select: { id: true, countedAt: true } });
    const gives = ({ number, rollId, lengths }: CutRoll): FromRoll => {
      const countedAt = measured.find((m) => m.id === rollId)?.countedAt ?? null;
      return { number, cm: lengths.reduce((sum, l) => (measuredSince(countedAt, l.cutAt) ? sum : sum + l.cm), 0) };
    };
    return {
      pieces: pieces.map((p): OrderPiece => {
        const cut = cuts.get(p.itemId) ?? [];
        const cutAt = cutAtOf(p);
        return {
          itemId: p.itemId, number: p.number, nameAr: p.nameAr, nameEn: p.nameEn, who: p.who, quantity: p.quantity, promisedOn: p.promisedOn, cancelled: p.cancelled,
          facts: factsOf(p, shelf, cut, unsaid.has(p.itemId)), pieceCm: p.pieceCm, ownPieceCm: p.row?.pieceCm ?? null, usualCm: p.usualCm,
          clothId: cut[0]?.clothId ?? (p.source.kind === 'cloth' ? p.source.clothId : null), open: waits(p), early: !!p.row?.cutAt && uncut(p) && cut.length > 0,
          known: !!p.row?.cutAt, settled: !!p.row?.settledAt && !p.row.cutAt, gives: cut.map(gives),
          finished: cutAt ? finished.filter((r) => measuredSince(r.countedAt, cutAt)).map(({ countedAt: _, ...r }) => r) : [],
        };
      }),
      cloths: shelf.cloths.filter((c) => c.active || pieces.some((p) => p.source.kind === 'cloth' && p.source.clothId === c.id)).map((c) => ({ id: c.id, nameAr: c.nameAr, nameEn: c.nameEn, freeCm: c.standing.freeCm })),
      rolls: shelf.cloths.flatMap((c) => c.rolls.map((r) => ({ number: r.number, lot: r.lot, cm: r.cm, clothId: c.id, nameAr: c.nameAr, nameEn: c.nameEn }))),
    };
  });
}

export type SetClothResult =
  | { ok: true }
  | { ok: false; reason: 'notFound' | 'closed' }
  | { ok: false; reason: 'invalid'; problems: Partial<Record<'cloth' | 'ownWhat' | 'ownMetres' | 'pieceMetres', ClothProblem>> };

/** Changes what an order is made from, or what one piece of it takes, until it is cut. */
export async function setCloth(viewer: Viewer, itemId: string, choice: ClothChoice & { pieceMetres: string }): Promise<SetClothResult> {
  assertChoosesCloth(viewer);
  if (!isUuid(itemId)) return { ok: false, reason: 'notFound' };
  return withTenant(viewer.tenantId, async (tx): Promise<SetClothResult> => {
    await assertModule(tx, 'stock');
    const piece = await heldPiece(tx, itemId);
    if (!piece) return { ok: false, reason: 'notFound' };
    if (!waits(piece)) return { ok: false, reason: 'closed' };
    const known = piece.source.kind === 'cloth' ? piece.source.clothId : null;
    const offered = await tx.stockCloth.findMany({ where: { OR: [{ active: true }, ...(known ? [{ id: known }] : [])] }, select: { id: true, nameAr: true, nameEn: true } });
    const read = readChoice(choice, offered.map((c) => c.id));
    const typed = choice.pieceMetres.trim();
    const cm = typed ? parseMetres(typed) : null;
    const pieceProblem = typed && (!cm || cm > PIECE_MAX_CM) ? ({ pieceMetres: 'invalid' } as const) : {};
    if (!read.ok || 'pieceMetres' in pieceProblem) return { ok: false, reason: 'invalid', problems: { ...(read.ok ? {} : read.problems), ...pieceProblem } };
    const { chosen } = read;
    const cloth = offered.find((c) => c.id === chosen.clothId);
    const was = piece.row;
    const kept = chosen.source === 'own' && was?.source === 'own';
    await saveItem(tx, itemId, { ...chosen, pieceCm: cm, ownAt: chosen.source === 'own' ? (kept ? was.ownAt : new Date()) : null, ...(kept ? {} : { backCm: null, backAt: null }) });
    await audit(tx, {
      actorId: viewer.staffId,
      action: 'stock.order_cloth',
      entity: 'order',
      entityId: piece.orderId,
      // Never what was typed about the customer's cloth: this log can't be changed when they are deleted.
      before: { source: was?.source ?? null, clothId: known, ownCm: was?.ownCm ?? null, pieceCm: was?.pieceCm ?? null },
      after: { number: piece.number, source: chosen.source, clothId: chosen.clothId, ownCm: chosen.ownCm, ...(cloth ? { nameAr: cloth.nameAr, nameEn: cloth.nameEn } : {}), pieceCm: cm },
    });
    return { ok: true };
  });
}

/* ---------- the customer's own cloth ---------- */

export interface OwnCloth {
  itemId: string;
  number: number;
  who: string;
  what: string;
  cm: number;
  at: Date;
  /** It has left the cutter's table */
  cut: boolean;
  cancelled: boolean;
  /** What the order takes, by the shop's own figure; null while it has none */
  takesCm: number | null;
  backCm: number | null;
  backAt: Date | null;
}

/** The cloths customers brought: those of which something may still have to go back first. */
export async function ownCloths(viewer: Viewer): Promise<OwnCloth[]> {
  assertChoosesCloth(viewer);
  return withTenant(viewer.tenantId, async (tx) => {
    await assertModule(tx, 'stock');
    // A customer who was deleted has nothing to come back for.
    const pieces = await loadPieces(tx, { stockItem: { is: { source: 'own' } }, order: { customer: { deletedAt: null } } });
    const list = pieces.flatMap((p): OwnCloth[] => {
      const r = p.row;
      if (!r?.ownWhat || r.ownCm === null || !r.ownAt) return [];
      return [{ itemId: p.itemId, number: p.number, who: p.who, what: r.ownWhat, cm: r.ownCm, at: r.ownAt, cut: !uncut(p), cancelled: p.cancelled, takesCm: p.pieceCm === null ? null : p.pieceCm * p.quantity, backCm: r.backCm, backAt: r.backAt }];
    });
    return list.sort((a, b) => Number(a.backAt !== null) - Number(b.backAt !== null) || b.at.getTime() - a.at.getTime()).slice(0, 200);
  });
}

export type GiveBackResult = { ok: true } | { ok: false; reason: 'notFound' | 'required' | 'invalid' | 'tooMuch' };

/** Writes what was given back to the customer of the cloth they brought; nothing left is 0. */
export async function giveBack(viewer: Viewer, itemId: string, metres: string): Promise<GiveBackResult> {
  assertChoosesCloth(viewer);
  if (!isUuid(itemId)) return { ok: false, reason: 'notFound' };
  const cm = parseMetres(metres);
  if (cm === null) return { ok: false, reason: metres.trim() ? 'invalid' : 'required' };
  return withTenant(viewer.tenantId, async (tx): Promise<GiveBackResult> => {
    await assertModule(tx, 'stock');
    const piece = await heldPiece(tx, itemId);
    if (!piece || piece.row?.source !== 'own' || piece.row.ownCm === null) return { ok: false, reason: 'notFound' };
    if (cm > piece.row.ownCm) return { ok: false, reason: 'tooMuch' };
    await saveItem(tx, itemId, { backCm: cm, backAt: new Date() });
    await audit(tx, { actorId: viewer.staffId, action: 'stock.own_back', entity: 'order', entityId: piece.orderId, after: { number: piece.number, cm } });
    return { ok: true };
  });
}

/* ---------- a customer's right to a copy, and to be deleted (decision 426) ---------- */

/** What was written about these pieces: the cloth they are made from, and the one the customer brought. */
export async function keptAbout(tx: TenantDb, itemIds: readonly string[]): Promise<Map<string, PieceKept>> {
  if (!itemIds.length) return new Map();
  const cuts = await cutsOf(tx, itemIds);
  const rows = await tx.stockItem.findMany({ where: { itemId: { in: [...itemIds] } }, select: { itemId: true, clothId: true, ownWhat: true, ownCm: true, ownAt: true, backCm: true, backAt: true } });
  const cloths = await tx.stockCloth.findMany({ where: { id: { in: [...[...cuts.values()].flat(), ...rows].flatMap((r) => r.clothId ?? []) } }, select: { id: true, nameAr: true } });
  return new Map(itemIds.flatMap((id) => {
    const row = rows.find((r) => r.itemId === id);
    const cut = cuts.get(id) ?? [];
    const clothId = cut[0]?.clothId ?? row?.clothId;
    const own = row?.ownWhat && row.ownCm !== null && row.ownAt ? { what: row.ownWhat, metres: row.ownCm / 100, broughtAt: row.ownAt.toISOString(), givenBackMetres: row.backCm === null ? null : row.backCm / 100, givenBackAt: row.backAt?.toISOString() ?? null } : null;
    // A row can hold no more than a note to ourselves, such as a cut that nobody has to say any more.
    if (!clothId && !own) return [];
    return [[id, { cloth: cloths.find((c) => c.id === clothId)?.nameAr ?? null, cutMetres: cut.length ? cut.reduce((sum, r) => sum + r.cm, 0) / 100 : null, ownCloth: own }] as const];
  }));
}

/** What stands in for the words about a cloth whose customer was deleted: its metres and days stay with the order. */
const FORGOTTEN = '—';

/** Takes out the words typed about the cloth the customer brought. */
export async function forget(tx: TenantDb, itemIds: readonly string[]): Promise<void> {
  if (itemIds.length) await tx.stockItem.updateMany({ where: { itemId: { in: [...itemIds] }, ownWhat: { not: null } }, data: { ownWhat: FORGOTTEN } });
}
