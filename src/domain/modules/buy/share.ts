/**
 * What a supplier's invoice is for (decision 459): cloth waits in the stock until it is cut, and products on their shelf
 * until they are sold (499); buttons and thread are used up as they come. By what the goods cost, as the order says it.
 * What has no price yet takes what the rest of the invoice leaves: the cloth first, by far the dearer, then the products.
 */
import type { LineKind } from './order';

export interface Bought {
  kind: LineKind;
  count: number;
  /** For one of them, before VAT; null while nobody knows it */
  price: number | null;
}

const PARTS = ['cloth', 'goods', 'rest'] as const;
/** From nothing to all of the invoice, for each. */
export type Shares = Record<(typeof PARTS)[number], number>;

const partOf = (kind: LineKind): keyof Shares => (kind === 'cloth' || kind === 'goods' ? kind : 'rest');

/** Null when nobody knows what was bought. `net`: the invoice before VAT. */
export function sharesOf(goods: readonly Bought[], net: number): Shares | null {
  const parts = PARTS.flatMap((part) => {
    const of = goods.filter((g) => g.count > 0 && partOf(g.kind) === part);
    return of.length ? [{ part, worth: of.every((g) => g.price !== null) ? of.reduce((sum, g) => sum + g.count * (g.price ?? 0), 0) : null }] : [];
  });
  const [first] = parts;
  if (!first) return null;
  const none: Shares = { cloth: 0, goods: 0, rest: 0 };
  const unpriced = parts.find((p) => p.worth === null), known = parts.reduce((sum, p) => sum + (p.worth ?? 0), 0);
  const all = unpriced ? Math.max(net, known) : known;
  if (all <= 0) return { ...none, [(unpriced ?? first).part]: 1 };
  const shares = { ...none, ...Object.fromEntries(parts.map((p) => [p.part, (p.worth ?? 0) / all])) };
  return unpriced ? { ...shares, [unpriced.part]: 1 - known / all } : shares;
}
