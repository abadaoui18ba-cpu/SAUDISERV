/**
 * The shop's offers and its loyalty card (decisions 476 and 477). An offer is one of a few kinds,
 * each with its own condition; it applies by itself when a person's order is taken, and one order takes one.
 */
import { daysBetween, type Day } from '../../calendar';

export const OFFER_KINDS = ['every', 'family', 'until', 'back', 'card'] as const;
export type OfferKind = (typeof OFFER_KINDS)[number];

export function isOfferKind(value: unknown): value is OfferKind {
  return typeof value === 'string' && (OFFER_KINDS as readonly string[]).includes(value);
}

export const OFFER_NAME_MAX = 60;
/** One of every so many: four and the fifth, or the card's six and the seventh. */
export const EVERY_LIMITS = { min: 2, max: 20 } as const;
/** An order of another of the family counts as taken together for so many days. */
export const FAMILY_DAYS = 7;
/** Without an order for so long, a customer is one who comes back. */
export const BACK_DAYS = 180;

/** What an offer of each kind asks for beside its name and its percent. */
export const NEEDS: Record<OfferKind, { every: boolean; until: 'required' | 'optional' }> = {
  every: { every: true, until: 'optional' },
  family: { every: false, until: 'optional' },
  until: { every: false, until: 'required' },
  back: { every: false, until: 'optional' },
  card: { every: true, until: 'optional' },
};

/** What an order is, for its offers. */
export interface OrderFacts {
  /** For a company, whose price is agreed with it: no offer holds */
  company: boolean;
  today: Day;
  /** The day of the customer's last order; none for a first one */
  lastOrder: Day | null;
  /** Another of the customer's people had an order in the last FAMILY_DAYS days */
  familyLately: boolean;
  /** Thobes the card has earned and not given yet */
  earned: number;
}

/** Whether an offer that is on holds for this order. */
export function offerHolds(offer: { kind: OfferKind; until: Day | null }, order: OrderFacts): boolean {
  if (order.company || (offer.until !== null && order.today > offer.until)) return false;
  switch (offer.kind) {
    case 'every':
    case 'until':
      return true;
    case 'family':
      return order.familyLately;
    case 'back':
      return order.lastOrder !== null && daysBetween(order.lastOrder, order.today) > BACK_DAYS;
    case 'card':
      return order.earned > 0;
  }
}

export interface CardState {
  /** Thobes on the card now, towards the next one */
  filled: number;
  every: number;
  /** Earned and not given yet */
  earned: number;
}

/**
 * The card counts what was handed over since it began, less the thobes it gave: a gift doesn't earn
 * the next one. Each full card earns one, and a gift uses up a card of the size it had when it was
 * given: made longer or shorter since, what is left on it is what nobody gave a gift for yet.
 */
export function cardState(every: number, delivered: number, given: { delivered: number; used: number }): CardState {
  const left = Math.max(0, delivered - given.delivered - given.used);
  return { filled: left % every, every, earned: Math.floor(left / every) };
}
