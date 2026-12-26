/**
 * From sales to profit (decision 461). Sales are the tax invoices issued, before VAT; in a shop that isn't
 * registered, the orders taken. The cloth counts when it is cut, not when it is bought, a product when it is sold
 * (decision 499), and wages are the month's, whenever they are paid: that is why profit isn't the cash that moved.
 */
import type { Account } from '../../ledger';
import type { UsedAccount } from './used';

export type Sums = Partial<Record<Account, number>>;

/** What the shop spends that isn't cloth or wages, in the order the page shows it when equal. */
export const RUNNING = ['rent', 'power', 'gov', 'fix', 'ads', 'fees', 'other'] as const satisfies readonly Account[];
const LOSSES = ['loss', 'till'] as const satisfies readonly Account[];

export interface MonthFigures {
  sales: number;
  /** Cloth and supplies */
  cloth: number;
  /** What the products sold cost */
  goods: number;
  /** With what the shop pays the social insurance */
  wages: number;
  running: number;
  /** Cloth and products a count didn't find or that were written off, and what the drawers were short of */
  losses: number;
  costs: number;
  profit: number;
}

/** `live`: what isn't in the ledger yet for a month that is still open: the cloth cut, the products sold and lost, and the wages so far. */
export function figuresOf(sums: Sums, live: Partial<Record<UsedAccount | 'wages', number>> = {}): MonthFigures {
  const of = (accounts: readonly Account[]) => accounts.reduce((sum, a) => sum + (sums[a] ?? 0), 0);
  const sales = -of(['sales']) + 0, cloth = of(['cloth']) + (live.cloth ?? 0), goods = of(['goods']) + (live.goods ?? 0), wages = of(['wages', 'insurance']) + (live.wages ?? 0), running = of(RUNNING);
  const losses = of(LOSSES) + (live.loss ?? 0), costs = cloth + goods + wages + running + losses;
  return { sales, cloth, goods, wages, running, losses, costs, profit: sales - costs };
}

/** A part of a whole as a whole percentage; null when there is no whole. */
export function share(part: number, whole: number): number | null {
  return whole > 0 ? Math.round((part / whole) * 100) : null;
}

export interface BreakEven {
  /** What comes whatever is made */
  fixed: number;
  /** What the products left of their sales covers some of it first */
  goods: number;
  leaves: number;
  pieces: number;
}

/**
 * The pieces that cover a month's costs that come whatever is made (decision 461): each leaves what it sold for less
 * its cloth and its piece pay. What the shop sells beside them leaves its price less its cost, and that comes off
 * first (decision 499): `goods`, what the products sold for. Null while a piece leaves nothing, or none was made.
 */
export function breakEven(m: { figures: MonthFigures; goods: number; piecePay: number; pieces: number }): BreakEven | null {
  if (m.pieces <= 0) return null;
  const { sales, cloth, costs } = m.figures, changing = cloth + m.piecePay, leaves = (sales - m.goods - changing) / m.pieces, fixed = costs - changing - m.figures.goods, goods = m.goods - m.figures.goods;
  return leaves > 0 ? { fixed, goods, leaves: Math.round(leaves), pieces: Math.max(0, Math.ceil((fixed - goods) / leaves)) } : null;
}
