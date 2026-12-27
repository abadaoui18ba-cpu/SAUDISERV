/**
 * What to order (decision 435): the cloths and supplies that go under what the shop wants to have, or that
 * orders wait for, once what is on its way has come. Quantities are the stock's: centimetres of a cloth,
 * thousandths of a supply's unit.
 */

export interface Wanted {
  /** What no order waits for */
  free: number;
  /** What orders wait for and nothing in the shop is left for */
  short: number;
  /** What the shop wants to have at least; null when it never said */
  min: number | null;
  /** Running out of it matters even without a minimum: buttons, not a cloth of last winter */
  always: boolean;
  /** What a roll or a pack of it holds; null when nobody said */
  pack: number | null;
}

export interface Need {
  /** Orders wait for more than there is; there is enough of it, but no roll is long enough for a piece; it goes under the minimum; there is none left */
  reason: 'short' | 'rolls' | 'low' | 'none';
  /** What there is with what is on its way, less what orders wait for; less than nothing when that isn't enough */
  have: number;
  /** What orders wait for that neither the shop nor what is on its way can give */
  missing: number;
  /** How much to order: null when nobody can tell */
  quantity: number | null;
  /** The same in whole rolls or packs */
  packs: number | null;
}

/** What to order of one thing, or null: enough to have twice the minimum, and never less than the orders wait for. */
export function needOf(good: Wanted, onTheWay: number): Need | null {
  const have = good.free + onTheWay - good.short;
  const missing = Math.max(0, good.short - onTheWay);
  const low = good.min !== null && have < good.min;
  const none = good.always && have <= 0;
  if (!missing && !low && !none) return null;
  const wanted = Math.max(missing, good.min === null ? 0 : 2 * good.min - have);
  return {
    reason: missing ? (have < 0 ? 'short' : 'rolls') : low ? 'low' : 'none',
    have,
    missing,
    quantity: wanted || null,
    packs: good.pack ? Math.max(1, Math.ceil(wanted / good.pack)) : null,
  };
}
