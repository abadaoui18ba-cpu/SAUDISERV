import 'server-only';
import type { Day } from '@/domain/calendar';
import { matchesOf, sourceOf, type ItemSource, type StudioCloth } from '@/domain/modules/stock/cloth';
import { parseSteps, pieceCm, type Need } from '@/domain/modules/stock/need';
import type { CutPlan, RollLeft } from '@/domain/modules/stock/plan';
import { byTurn, standingOf, type Hold, type Standing } from '@/domain/modules/stock/standing';
import type { GarmentKind, Stage } from '@/domain/order';
import { parseItemSnapshot } from '@/domain/order-item';
import type { Prisma } from '@/generated/prisma/client';
import type { TenantDb } from '../../tenant';

/*
 * What the shop has and who waits for it, read in one go: every page of the stock, the order form and
 * the cutter's card are worked out from it. Nothing of it is stored (decision 409).
 */

const ITEM_SELECT = { source: true, clothId: true, pieceCm: true, ownWhat: true, ownCm: true, ownAt: true, backCm: true, backAt: true, cutAt: true, unsaid: true, settledAt: true } as const satisfies Prisma.StockItemSelect;

const PIECE_SELECT = {
  id: true,
  quantity: true,
  stage: true,
  garmentTypeId: true,
  snapshot: true,
  garmentType: { select: { kind: true, nameAr: true, nameEn: true } },
  order: { select: { id: true, number: true, promisedOn: true, cancelledAt: true, customer: { select: { name: true } }, profile: { select: { name: true, relation: true } } } },
  stockItem: { select: ITEM_SELECT },
  events: { where: { kind: 'rework' }, take: 1, select: { id: true } },
} as const satisfies Prisma.OrderItemSelect;

type PieceRow = Prisma.OrderItemGetPayload<{ select: typeof PIECE_SELECT }>;
/** What the stock wrote down about a piece (stock_items); null while nobody said anything. */
export type ItemRow = PieceRow['stockItem'];

/** An order's piece, as the stock sees it. */
export interface Piece {
  itemId: string;
  orderId: string;
  /** The order's number */
  number: number;
  promisedOn: Day;
  cancelled: boolean;
  stage: Stage;
  /** The quality check sent it back once: it was cut before that, wherever it is now */
  again: boolean;
  quantity: number;
  kind: GarmentKind;
  garmentTypeId: string;
  nameAr: string;
  nameEn: string | null;
  /** Who it is for */
  who: string;
  /** What one takes: typed for this order, else the garment's. Null while the shop typed neither: the stock then says nothing of it (decision 407) */
  pieceCm: number | null;
  /** The garment's own figure, whatever was typed for this order */
  usualCm: number | null;
  source: ItemSource;
  row: ItemRow;
}

export interface ShelfRoll extends RollLeft {
  lengthCm: number;
  /** What the whole roll cost, halalas: the owner's alone (decision 416) */
  price: number | null;
}

export interface ShelfCloth {
  id: string;
  nameAr: string;
  nameEn: string | null;
  origin: string | null;
  supplier: string | null;
  studio: StudioCloth | null;
  rollCm: number | null;
  minCm: number | null;
  active: boolean;
  countedAt: Date | null;
  /** Those with something left, by their number */
  rolls: ShelfRoll[];
  standing: Standing;
}

export interface Shelf {
  /** What a piece of each garment takes, by the garment */
  needs: Map<string, Need>;
  /** The shop's own thobe, by which "still makes" and "offcut" are said */
  thobeCm: number | null;
  cloths: ShelfCloth[];
  /** The pieces that wait to be cut, in their turn */
  waiting: Piece[];
  /** Where each of them is to be cut from, by the piece */
  plans: Map<string, CutPlan>;
}

export const dayOf = (date: Date): Day => date.toISOString().slice(0, 10);

/** The studio's cloth a row names: all three, or none (a constraint of the database). */
export function studioOf(row: { cloth: string | null; colour: string | null; pattern: string | null }): StudioCloth | null {
  return row.cloth && row.colour && row.pattern ? ({ cloth: row.cloth, colour: row.colour, pattern: row.pattern } as StudioCloth) : null;
}

const CLOTH_SELECT = {
  id: true, nameAr: true, nameEn: true, origin: true, supplier: true, cloth: true, colour: true, pattern: true, rollCm: true, minCm: true, active: true, countedAt: true,
  rolls: { where: { leftCm: { gt: 0 } }, orderBy: { number: 'asc' }, select: { id: true, number: true, lot: true, leftCm: true, lengthCm: true, price: true } },
} as const satisfies Prisma.StockClothSelect;

type Matching = { id: string; studio: StudioCloth | null };

export async function loadNeeds(tx: TenantDb): Promise<{ needs: Map<string, Need>; thobeCm: number | null }> {
  const rows = await tx.stockNeed.findMany({ select: { garmentTypeId: true, cm: true, steps: true, garmentType: { select: { kind: true } } } });
  return {
    needs: new Map(rows.map((n) => [n.garmentTypeId, { cm: n.cm, steps: parseSteps(n.steps) }])),
    thobeCm: rows.find((n) => n.garmentType.kind === 'thobe')?.cm ?? null,
  };
}

function pieceOf(row: PieceRow, needs: Map<string, Need>, offered: readonly Matching[]): Piece {
  const snap = parseItemSnapshot(row.snapshot);
  const { order } = row;
  const usualCm = pieceCm(needs.get(row.garmentTypeId), snap?.measurements?.mm.length ?? null);
  return {
    itemId: row.id,
    orderId: order.id,
    number: order.number,
    promisedOn: dayOf(order.promisedOn),
    cancelled: order.cancelledAt !== null,
    stage: row.stage,
    again: row.events.length > 0,
    quantity: row.quantity,
    kind: row.garmentType.kind,
    garmentTypeId: row.garmentTypeId,
    nameAr: snap?.garment.nameAr ?? row.garmentType.nameAr,
    nameEn: snap ? snap.garment.nameEn : row.garmentType.nameEn,
    who: order.profile.relation === 'self' ? order.customer.name : order.profile.name,
    pieceCm: row.stockItem?.pieceCm ?? usualCm,
    usualCm,
    source: sourceOf(row.stockItem, matchesOf(snap?.kind === 'design' ? snap.spec : null, offered)),
    row: row.stockItem,
  };
}

/** The cloths a design may find by itself: those the shop offers. */
async function offeredCloths(tx: TenantDb): Promise<Matching[]> {
  const rows = await tx.stockCloth.findMany({ where: { active: true, cloth: { not: null } }, select: { id: true, cloth: true, colour: true, pattern: true } });
  return rows.map((c) => ({ id: c.id, studio: studioOf(c) }));
}

/** An alteration takes no cloth of the shop's: the stock knows nothing of it. */
const TAKES_CLOTH = { garmentType: { kind: { not: 'alteration' } } } as const satisfies Prisma.OrderItemWhereInput;

/** These pieces, whatever their stage; those of an alteration are left out. */
export async function loadPieces(tx: TenantDb, where: Prisma.OrderItemWhereInput): Promise<Piece[]> {
  const rows = await tx.orderItem.findMany({ where: { AND: [where, TAKES_CLOTH] }, orderBy: [{ order: { number: 'desc' } }, { position: 'asc' }], select: PIECE_SELECT });
  if (!rows.length) return [];
  const { needs } = await loadNeeds(tx);
  const offered = await offeredCloths(tx);
  return rows.map((r) => pieceOf(r, needs, offered));
}

export async function loadPiece(tx: TenantDb, itemId: string): Promise<Piece | null> {
  return (await loadPieces(tx, { id: itemId }))[0] ?? null;
}

/** Not cut yet, as far as the workshop knows: on the way to the cutter's table, or on it for the first time. */
export function uncut(p: Pick<Piece, 'stage' | 'again'>): boolean {
  return !p.again && (p.stage === 'new' || p.stage === 'cut');
}

/** Waits to be cut, and nobody recorded its cut before the time. */
export function waits(p: Pick<Piece, 'stage' | 'again' | 'cancelled' | 'row'>): boolean {
  return uncut(p) && !p.cancelled && !p.row?.cutAt;
}

/**
 * The shelf now. `cutting`: a piece that has just left the cutter's table, taken as if it were still on
 * it, to see where it was to be cut from.
 */
export async function loadShelf(tx: TenantDb, cutting: string | null = null): Promise<Shelf> {
  const { needs, thobeCm } = await loadNeeds(tx);
  const rows = await tx.stockCloth.findMany({ orderBy: [{ nameAr: 'asc' }, { createdAt: 'asc' }], select: CLOTH_SELECT });
  const cloths = rows.map((c) => ({ ...c, studio: studioOf(c), rolls: c.rolls.map((r): ShelfRoll => ({ id: r.id, number: r.number, lot: r.lot, cm: r.leftCm, lengthCm: r.lengthCm, price: r.price })) }));
  const offered = cloths.filter((c) => c.active);

  // The same as waits(): what the quality check sent back was cut already, and holds no second length.
  const open: Prisma.OrderItemWhereInput = { stage: { in: ['new', 'cut'] }, order: { cancelledAt: null }, events: { none: { kind: 'rework' } }, OR: [{ stockItem: { is: null } }, { stockItem: { is: { cutAt: null } } }] };
  const items = await tx.orderItem.findMany({ where: { AND: [cutting ? { OR: [open, { id: cutting }] } : open, TAKES_CLOTH] }, select: PIECE_SELECT });
  const turn = (p: Piece) => ({ atCutting: p.stage === 'cut' || p.itemId === cutting, promisedOn: p.promisedOn, number: p.number });
  const waiting = items.map((i) => pieceOf(i, needs, offered)).sort((a, b) => byTurn(turn(a), turn(b)));

  const holds = waiting.flatMap((p): Hold[] => (p.source.kind === 'cloth' && p.pieceCm !== null ? [{ itemId: p.itemId, clothId: p.source.clothId, pieces: p.quantity, pieceCm: p.pieceCm, ...turn(p) }] : []));
  const plans = new Map<string, CutPlan>();
  const stood = cloths.map((c): ShelfCloth => {
    const of = standingOf(c, holds.filter((h) => h.clothId === c.id), thobeCm);
    for (const [itemId, plan] of of.plans) plans.set(itemId, plan);
    return { id: c.id, nameAr: c.nameAr, nameEn: c.nameEn, origin: c.origin, supplier: c.supplier, studio: c.studio, rollCm: c.rollCm, minCm: c.minCm, active: c.active, countedAt: c.countedAt, rolls: c.rolls, standing: of.standing };
  });
  return { needs, thobeCm, cloths: stood, waiting, plans };
}

/** Holds the cloth until the transaction ends: its rolls change one at a time. After the order's row, always in that order. */
export async function lockCloth(tx: TenantDb, id: string): Promise<boolean> {
  return (await tx.$queryRaw<{ id: string }[]>`SELECT id FROM stock_cloths WHERE id = ${id}::uuid FOR UPDATE`).length > 0;
}
