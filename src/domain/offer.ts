/**
 * A price cut an order can take, whatever thought of it (the Marketing section's offers and loyalty
 * card, decision 476): so much off some of its pieces. One order takes one offer at most. The order
 * form and the server work it out with the same function; the server's is the one that counts.
 */

export interface Offer {
  id: string;
  nameAr: string;
  nameEn: string | null;
  /** Off each piece that gets it: 1 to 100 */
  percent: number;
  /** One piece of every so many gets it (5: "four, and the fifth free"); null for all of them */
  every: number | null;
  /** No more pieces than this, whatever the order holds; null when nothing limits it */
  most: number | null;
}

/** What an order's piece keeps of the offer it took, for its invoice and its receipt. */
export interface DiscountName {
  ar: string;
  en: string | null;
}

/** How many of the order's pieces get it. */
export function offerPieces(offer: Pick<Offer, 'every' | 'most'>, quantity: number): number {
  const pieces = offer.every ? Math.floor(quantity / offer.every) : quantity;
  return Math.max(0, Math.min(pieces, offer.most ?? pieces, quantity));
}

/** What it takes off, halalas: a share of one piece's price to the riyal, as rush adds its own, for each piece that gets it. */
export function offerCut(offer: Pick<Offer, 'percent' | 'every' | 'most'>, unit: number, quantity: number): number {
  const each = offer.percent >= 100 ? unit : Math.min(unit, Math.round((unit * offer.percent) / 100 / 100) * 100);
  return each * offerPieces(offer, quantity);
}

/** The one that takes the most off this order, the first of equals; null when none takes anything. */
export function bestOffer<T extends Pick<Offer, 'percent' | 'every' | 'most'>>(offers: readonly T[], unit: number, quantity: number): T | null {
  let best: T | null = null, most = 0;
  for (const offer of offers) {
    const cut = offerCut(offer, unit, quantity);
    if (cut > most) [best, most] = [offer, cut];
  }
  return best;
}

/** What an offer took off a line, VAT included, and what it is called. */
export type Discount = {
  amount: number;
  nameAr: string;
  nameEn: string | null;
};

/** What an offer took off an order's piece, read from its row; null when nothing did. */
export function discountOf(row: { discount: number; discountName: unknown }): Discount | null {
  const name = row.discount > 0 ? readDiscountName(row.discountName) : null;
  return name ? { amount: row.discount, nameAr: name.ar, nameEn: name.en } : null;
}

/** A discount's name as an order's piece keeps it, read back; null for anything else. */
export function readDiscountName(value: unknown): DiscountName | null {
  if (typeof value !== 'object' || value === null) return null;
  const { ar, en } = value as Record<string, unknown>;
  return typeof ar === 'string' && ar ? { ar, en: typeof en === 'string' && en ? en : null } : null;
}
