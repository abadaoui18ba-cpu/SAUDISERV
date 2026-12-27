/**
 * A supplier's record (decision 439): what its own orders say, and no judgement before there are enough of
 * them. Only an order that was sent to it counts: what the owner bought in person says nothing about time.
 */
import { daysBetween, type Day } from '../../calendar';
import { ONE } from './order';

/** Orders before the record says anything of a supplier. */
export const RECORD_ORDERS = 3;
/** The part of its orders that a dependable supplier brings on time. */
const ON_TIME = 0.85;
/** Of its rolls, how many may come short or flawed before each of them is worth a look. */
const WRONG = 0.05;
/** A roll shorter than it was ordered by more than this isn't measured differently: it is short. */
const ROLL_SHORT = 0.02;

export interface PastOrder {
  sentOn: Day | null;
  /** The day that was asked for */
  askedOn: Day | null;
  /** The day its last goods came; null while something is missing, or won't come */
  cameOn: Day | null;
  /** Rolls that came, and of them those that were short */
  rolls: number;
  shortRolls: number;
  /** Rolls and packs that went back, or were kept for less, for their colour or a flaw */
  flaws: number;
}

/** Dependable; to be ordered from earlier; whose goods are to be looked at as they come; not enough to say. */
export type Verdict = 'good' | 'earlier' | 'check' | 'unknown';

export interface SupplierRecord {
  /** Orders whose day has come */
  judged: number;
  onTime: number;
  /** Days between sending an order and having all of it; null when none came yet */
  days: number | null;
  rolls: number;
  shortRolls: number;
  flaws: number;
  verdict: Verdict;
}

export function recordOf(orders: readonly PastOrder[], today: Day): SupplierRecord {
  const sent = orders.filter((o) => o.sentOn !== null && o.askedOn !== null);
  const judged = sent.filter((o) => o.cameOn !== null || (o.askedOn ?? today) < today);
  const onTime = judged.filter((o) => o.cameOn !== null && o.cameOn <= (o.askedOn ?? today)).length;
  const took = sent.flatMap((o) => (o.cameOn !== null && o.sentOn !== null ? [daysBetween(o.sentOn, o.cameOn)] : []));
  const sum = (of: (o: PastOrder) => number) => orders.reduce((total, o) => total + of(o), 0);
  const flaws = sum((o) => o.flaws);
  const rolls = sum((o) => o.rolls);
  const shortRolls = sum((o) => o.shortRolls);
  const wrong = flaws + shortRolls > rolls * WRONG;
  const verdict: Verdict = judged.length < RECORD_ORDERS ? 'unknown' : onTime / judged.length < ON_TIME ? 'earlier' : wrong ? 'check' : 'good';
  return {
    judged: judged.length, onTime, days: took.length ? Math.round((took.reduce((a, b) => a + b, 0) / took.length) * 10) / 10 : null,
    rolls, shortRolls, flaws, verdict,
  };
}

/** Whether a roll came short of what was ordered. */
export function isShort(ordered: number | null, came: number | null): boolean {
  return ordered !== null && came !== null && came < ordered * (1 - ROLL_SHORT);
}

/** How long a supplier takes, in whole days, for the day a new order is expected; null when nothing came from it yet. */
export function usualDays(record: Pick<SupplierRecord, 'days'>): number | null {
  return record.days === null ? null : Math.max(1, Math.ceil(record.days));
}

/** What a supply's pack holds, as many of its unit: 144000 → 144. */
export const inUnits = (thousandths: number): number => thousandths / ONE;

export interface PriceStep {
  /** For one, before VAT */
  price: number;
  /** The day of the first order at this price */
  since: Day;
}

/** Prices shown of one thing at most: what it costs now, and what it cost before. */
export const PRICE_STEPS = 4;

/** What one thing cost from order to order, the latest first: a price that stayed is said once. */
export function priceSteps(orders: readonly { on: Day; price: number }[]): PriceStep[] {
  const steps: PriceStep[] = [];
  for (const { on, price } of [...orders].sort((a, b) => a.on.localeCompare(b.on))) if (steps[0]?.price !== price) steps.unshift({ price, since: on });
  return steps.slice(0, PRICE_STEPS);
}

/** How much more it costs than at the first of these prices, in whole percent; less than nothing when it costs less. */
export function priceRise(steps: readonly PriceStep[]): number {
  const [now, first] = [steps[0], steps.at(-1)];
  return now && first?.price ? Math.round(((now.price - first.price) / first.price) * 100) : 0;
}
