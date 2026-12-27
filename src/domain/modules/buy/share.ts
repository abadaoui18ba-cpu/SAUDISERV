/**
 * How much of a supplier's invoice is cloth (decision 459): it waits in the stock until it is cut, and buttons and
 * thread are used up as they come. By what the goods cost, as the order says it. Where only one of the two has all its
 * prices, the rest of the invoice is the other's; where neither has, the invoice is cloth, by far the dearer.
 */
import type { LineKind } from './order';

export interface Bought {
  kind: LineKind;
  count: number;
  /** For one of them, before VAT; null while nobody knows it */
  price: number | null;
}

/** From nothing to all of it; null when nobody knows what was bought. `net`: the invoice before VAT. */
export function clothShare(goods: readonly Bought[], net: number): number | null {
  const kept = goods.filter((g) => g.count > 0), cloth = kept.filter((g) => g.kind === 'cloth'), rest = kept.filter((g) => g.kind !== 'cloth');
  if (!kept.length) return null;
  if (!cloth.length || !rest.length) return cloth.length ? 1 : 0;
  const worth = (of: readonly Bought[]) => (of.every((g) => g.price !== null) ? of.reduce((sum, g) => sum + g.count * (g.price ?? 0), 0) : null);
  const c = worth(cloth), r = worth(rest);
  if (c !== null && r !== null) return c + r > 0 ? c / (c + r) : 1;
  if (net <= 0 || (c === null && r === null)) return 1;
  return c !== null ? Math.min(1, c / net) : Math.max(0, 1 - (r ?? 0) / net);
}
