/**
 * What a thobe costs and what to ask for it (decision 466): its cloth, its supplies and its making, then its share of
 * what comes whatever is made. Prices end in five riyals, as shops price.
 */
import { VAT_PERCENT } from '../../order';

export interface CostInput {
  /** Halalas a metre, and centimetres */
  metre: number;
  cm: number;
  supplies: number;
  work: number;
  /** Its share of rent, fixed wages and the rest */
  fixed: number;
  /** Registered for VAT: the price includes it */
  vat: boolean;
}

export interface Costing {
  cloth: number;
  /** What this thobe takes by itself */
  direct: number;
  /** The least to ask without losing, and what leaves a quarter of the price before VAT */
  floor: number;
  fair: number;
}

/** What stays of the fair price, before VAT. */
export const FAIR_SHARE = 0.25;
const STEP = 500;

const asked = (net: number, vat: boolean) => Math.ceil((vat ? (net * (100 + VAT_PERCENT)) / 100 : net) / STEP) * STEP;

export function costingOf(i: CostInput): Costing {
  const cloth = Math.round((i.metre * i.cm) / 100), direct = cloth + i.supplies + i.work;
  return { cloth, direct, floor: asked(direct + i.fixed, i.vat), fair: asked((direct + i.fixed) / (1 - FAIR_SHARE), i.vat) };
}

/** What a price leaves: before the shared costs, and after them; and the share of the price that stays. */
export function leavesOf(price: number, c: Pick<Costing, 'direct'>, fixed: number, vat: boolean): { net: number; vat: number; before: number; after: number; share: number } {
  const tax = vat ? Math.round((price * VAT_PERCENT) / (100 + VAT_PERCENT)) : 0, net = price - tax, before = net - c.direct, after = before - fixed;
  return { net, vat: tax, before, after, share: net > 0 ? Math.round((after / net) * 100) : 0 };
}

/** How good a margin is, for its colour: a loss or almost, thin, or fine. */
export function marginTone(share: number): 'bad' | 'late' | 'good' {
  return share < 15 ? 'bad' : share < 30 ? 'late' : 'good';
}
