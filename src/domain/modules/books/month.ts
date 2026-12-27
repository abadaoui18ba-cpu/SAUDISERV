/**
 * From sales to profit (decision 461). Sales are the tax invoices issued, before VAT; in a shop that isn't
 * registered, the orders taken. The cloth counts when it is cut, not when it is bought, and wages are the month's,
 * whenever they are paid: that is why profit isn't the cash that moved.
 */
import type { Account } from '../../ledger';

export type Sums = Partial<Record<Account, number>>;

/** What the shop spends that isn't cloth or wages, in the order the page shows it when equal. */
export const RUNNING = ['rent', 'power', 'gov', 'fix', 'ads', 'fees', 'other'] as const satisfies readonly Account[];
const LOSSES = ['loss', 'till'] as const satisfies readonly Account[];

export interface MonthFigures {
  sales: number;
  /** Cloth and supplies */
  cloth: number;
  /** With what the shop pays the social insurance */
  wages: number;
  running: number;
  /** Cloth a count didn't find or that was written off, and what the drawers were short of */
  losses: number;
  costs: number;
  profit: number;
}

/** `live`: what isn't in the ledger yet for a month that is still open: the cloth cut, and the wages so far. */
export function figuresOf(sums: Sums, live: { cloth: number; wages: number } = { cloth: 0, wages: 0 }): MonthFigures {
  const of = (accounts: readonly Account[]) => accounts.reduce((sum, a) => sum + (sums[a] ?? 0), 0);
  const sales = -of(['sales']) + 0, cloth = of(['cloth']) + live.cloth, wages = of(['wages', 'insurance']) + live.wages, running = of(RUNNING), losses = of(LOSSES);
  const costs = cloth + wages + running + losses;
  return { sales, cloth, wages, running, losses, costs, profit: sales - costs };
}

/** A part of a whole as a whole percentage; null when there is no whole. */
export function share(part: number, whole: number): number | null {
  return whole > 0 ? Math.round((part / whole) * 100) : null;
}

/**
 * The pieces that cover a month's costs that come whatever is made (decision 461): each leaves what it sold for less
 * its cloth and its piece pay. Null while a piece leaves nothing, or none was made.
 */
export function breakEven(m: { sales: number; cloth: number; piecePay: number; costs: number; pieces: number }): { fixed: number; leaves: number; pieces: number } | null {
  if (m.pieces <= 0) return null;
  const changing = m.cloth + m.piecePay, leaves = (m.sales - changing) / m.pieces, fixed = m.costs - changing;
  return leaves > 0 ? { fixed, leaves: Math.round(leaves), pieces: Math.max(0, Math.ceil(fixed / leaves)) } : null;
}
