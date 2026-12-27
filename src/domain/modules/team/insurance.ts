/**
 * Social insurance (GOSI), as a help to work the month's pay out (decision 453). Its bill is the authority: what
 * Khayt shows is worked on the wage the shop typed, and the two can differ.
 *
 * - Pensions, Saudis only: 9% from each side; for those insured for the first time from 3 July 2024 on, half a
 *   point more each July, up to 11%.
 * - Unemployment (SANED), Saudis only: 0.75% from each side.
 * - Work injuries: 2% from the shop, for everybody.
 * Worked on the basic wage and the housing, from 1,500 riyals a month for Saudis and 400 for the others, up to 45,000.
 */
import type { Day } from '../../calendar';

export const INSURANCES = ['foreign', 'saudi', 'saudi_new', 'none'] as const;
export type Insurance = (typeof INSURANCES)[number];

export function isInsurance(value: unknown): value is Insurance {
  return typeof value === 'string' && (INSURANCES as readonly string[]).includes(value);
}

/** In hundredths of a percent. */
const PENSION = 900;
const UNEMPLOYMENT = 75;
const INJURIES = 200;
/** The new law's pensions, by the day each step starts. */
const NEW_PENSION: readonly (readonly [Day, number])[] = [['2024-07-03', 900], ['2025-07-01', 950], ['2026-07-01', 1000], ['2027-07-01', 1050], ['2028-07-01', 1100]];

const MAX_WAGE = 45_000_00;
const MIN_WAGE = { saudi: 1_500_00, foreign: 400_00 };

/** What the person and the shop pay on that day, in hundredths of a percent of the wage. */
export function insuranceRates(kind: Insurance, day: Day): { own: number; shop: number } {
  if (kind === 'none') return { own: 0, shop: 0 };
  if (kind === 'foreign') return { own: 0, shop: INJURIES };
  const pension = kind === 'saudi' ? PENSION : (NEW_PENSION.filter(([from]) => from <= day).at(-1)?.[1] ?? PENSION);
  return { own: pension + UNEMPLOYMENT, shop: pension + UNEMPLOYMENT + INJURIES };
}

export interface InsuranceFigures {
  /** The wage it is worked on, halalas */
  wage: number;
  own: number;
  shop: number;
  ownRate: number;
  shopRate: number;
}

export function insuranceOf(kind: Insurance, basic: number, housing: number, day: Day): InsuranceFigures {
  const rates = insuranceRates(kind, day);
  const typed = basic + housing;
  const wage = kind === 'none' || typed <= 0 ? 0 : Math.min(MAX_WAGE, Math.max(kind === 'foreign' ? MIN_WAGE.foreign : MIN_WAGE.saudi, typed));
  return { wage, own: Math.round((wage * rates.own) / 10_000), shop: Math.round((wage * rates.shop) / 10_000), ownRate: rates.own, shopRate: rates.shop };
}
