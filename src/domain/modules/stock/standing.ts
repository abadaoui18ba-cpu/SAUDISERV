/**
 * Where a cloth stands: what is in the shop, what of it is held for the orders that aren't cut yet, and
 * what is free (decision 409). Held cloth isn't stored anywhere: it follows from the orders.
 */
import type { Day } from '../../calendar';
import { after, makes, planCut, type CutPlan, type RollLeft } from './plan';

/** An order's piece that waits to be cut from a cloth of the shop. */
export interface Hold {
  itemId: string;
  clothId: string;
  pieces: number;
  pieceCm: number;
  /** It is with the cutter now */
  atCutting: boolean;
  promisedOn: Day;
  /** The order's number: of two promised for the same day, the one taken first */
  number: number;
}

/** What is with the cutter goes first, then the day promised. */
export function byTurn(a: Pick<Hold, 'atCutting' | 'promisedOn' | 'number'>, b: Pick<Hold, 'atCutting' | 'promisedOn' | 'number'>): number {
  return Number(b.atCutting) - Number(a.atCutting) || a.promisedOn.localeCompare(b.promisedOn) || a.number - b.number;
}

export type ClothState = 'short' | 'none' | 'low' | 'enough';

export interface Standing {
  /** Centimetres on the rolls; of them, those planned for the orders that wait; the rest */
  leftCm: number;
  heldCm: number;
  freeCm: number;
  /** Pieces of orders that no roll is left for, and the centimetres they take */
  missing: number;
  shortCm: number;
  /** The rolls once what is held is cut */
  free: RollLeft[];
  /** The shop's usual thobes that the free cloth still makes; null while the shop hasn't typed what one takes */
  makes: number | null;
  state: ClothState;
}

const total = (rolls: readonly RollLeft[]): number => rolls.reduce((sum, r) => sum + r.cm, 0);

/** Goes through the orders that wait for one cloth, in their turn, and gives each its rolls. */
export function standingOf(cloth: { minCm: number | null; rolls: readonly RollLeft[] }, holds: readonly Hold[], thobeCm: number | null): { standing: Standing; plans: Map<string, CutPlan> } {
  const plans = new Map<string, CutPlan>();
  let free: RollLeft[] = [...cloth.rolls];
  let missing = 0;
  let shortCm = 0;
  for (const h of [...holds].sort(byTurn)) {
    const plan = planCut(free, h.pieces, h.pieceCm);
    plans.set(h.itemId, plan);
    free = after(free, plan.cuts);
    missing += plan.missing;
    shortCm += plan.missing * h.pieceCm;
  }
  const leftCm = total(cloth.rolls);
  const freeCm = total(free);
  const state: ClothState = missing ? 'short' : !leftCm ? 'none' : cloth.minCm !== null && freeCm < cloth.minCm ? 'low' : 'enough';
  return { standing: { leftCm, heldCm: leftCm - freeCm, freeCm, missing, shortCm, free, makes: thobeCm === null ? null : makes(free, thobeCm), state }, plans };
}

/** Whether a cloth is worth ordering more of: an order waits for it, or it went under what the shop wants to have. */
export function runsLow(state: ClothState, minCm: number | null): boolean {
  return state === 'short' || state === 'low' || (state === 'none' && minCm !== null);
}
