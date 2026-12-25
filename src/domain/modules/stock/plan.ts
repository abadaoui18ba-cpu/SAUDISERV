/**
 * Which rolls an order is cut from (decision 409). Every piece is whole from one roll. The whole order
 * comes from one dye lot where a lot can carry it, because the shade of white differs a little from lot
 * to lot. And the shortest roll that fits goes first, so that the long ones stay whole.
 */

export interface RollLeft {
  id: string;
  /** The shop's number for it */
  number: number;
  /** Null when nobody typed it: the roll then counts as a lot of its own */
  lot: string | null;
  /** Centimetres left */
  cm: number;
}

/** So many of the order's pieces from this roll. */
export interface Cut {
  id: string;
  number: number;
  lot: string | null;
  pieces: number;
  cm: number;
}

export interface CutPlan {
  cuts: Cut[];
  /** Pieces that can be cut, and those there is no roll for */
  fits: number;
  missing: number;
  /** Dye lots the pieces come from: more than one is worth a look under the light */
  lots: number;
}

const lotOf = (r: RollLeft): string => (r.lot === null ? `roll ${r.id}` : `lot ${r.lot}`);
const fitsOn = (r: RollLeft, pieceCm: number): number => Math.floor(r.cm / pieceCm);
const inAll = (rolls: readonly RollLeft[], pieceCm: number): number => rolls.reduce((n, r) => n + fitsOn(r, pieceCm), 0);

/** The rolls by dye lot, the lot with the least cloth first. */
function byLot(rolls: readonly RollLeft[]): RollLeft[][] {
  const lots = new Map<string, RollLeft[]>();
  for (const r of rolls) lots.set(lotOf(r), [...(lots.get(lotOf(r)) ?? []), r]);
  const total = (lot: RollLeft[]) => lot.reduce((sum, r) => sum + r.cm, 0);
  return [...lots.values()].sort((a, b) => total(a) - total(b) || first(a) - first(b));
}
const first = (lot: RollLeft[]): number => Math.min(...lot.map((r) => r.number));

/** As many of the pieces as fit, from the shortest roll that takes one, then the next. */
function cutFrom(rolls: readonly RollLeft[], pieces: number, pieceCm: number): Cut[] {
  const cuts: Cut[] = [];
  let left = pieces;
  for (const r of [...rolls].sort((a, b) => a.cm - b.cm || a.number - b.number)) {
    const here = Math.min(left, fitsOn(r, pieceCm));
    if (here > 0) cuts.push({ id: r.id, number: r.number, lot: r.lot, pieces: here, cm: here * pieceCm });
    left -= here;
  }
  return cuts;
}

/** Where to cut an order's pieces from, each `pieceCm` long. */
export function planCut(rolls: readonly RollLeft[], pieces: number, pieceCm: number): CutPlan {
  const lot = byLot(rolls).find((l) => inAll(l, pieceCm) >= pieces);
  const cuts = cutFrom(lot ?? rolls, pieces, pieceCm);
  const fits = cuts.reduce((n, c) => n + c.pieces, 0);
  const from = new Set(cuts.map((c) => lotOf({ ...c, cm: 0 })));
  return { cuts, fits, missing: pieces - fits, lots: from.size };
}

/** How long the plan of the moment still says where a piece was cut from: enough for a worker that stood still a day, and no more. */
export const PLAN_STANDS_DAYS = 2;

export function planStands(cutAt: Date, now: Date): boolean {
  return now.getTime() - cutAt.getTime() <= PLAN_STANDS_DAYS * 86_400_000;
}

/** What stays on the rolls once these pieces are cut. */
export function after(rolls: readonly RollLeft[], cuts: readonly Pick<Cut, 'id' | 'cm'>[]): RollLeft[] {
  return rolls.map((r) => ({ ...r, cm: r.cm - cuts.filter((c) => c.id === r.id).reduce((sum, c) => sum + c.cm, 0) }));
}

/** Pieces the rolls still make: counted roll by roll, never joined across two. */
export function makes(rolls: readonly RollLeft[], pieceCm: number): number {
  return inAll(rolls, pieceCm);
}

/** The most pieces that a single dye lot makes. */
export function makesInOneLot(rolls: readonly RollLeft[], pieceCm: number): number {
  return Math.max(0, ...byLot(rolls).map((lot) => inAll(lot, pieceCm)));
}
