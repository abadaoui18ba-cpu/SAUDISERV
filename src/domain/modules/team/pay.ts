/**
 * A person's pay for a month (decisions 452, 453 and 456). The fixed wage is the month's, whatever its days; a day of
 * it is a thirtieth and an hour a two hundred and fortieth. Money is whole halalas.
 *
 * What the law says and Khayt holds to: an instalment of an advance takes at most a tenth of the wage, unless the
 * person agreed to more in writing; all that is taken off is at most half of it. An hour of overtime is paid as an
 * hour of the wage and half an hour of the basic one.
 */
import { firstOf, lastOf, type Day, type Month } from '../../calendar';
import { insuranceOf, type Insurance } from './insurance';

export const PAY_KINDS = ['month', 'piece'] as const;
export type PayKind = (typeof PAY_KINDS)[number];

export function isPayKind(value: unknown): value is PayKind {
  return typeof value === 'string' && (PAY_KINDS as readonly string[]).includes(value);
}

export const MONTH_DAYS = 30;
export const MONTH_HOURS = 240;

export interface PayAsked {
  kind: PayKind;
  /** A whole month's */
  basic: number;
  housing: number;
  other: number;
  insurance: Insurance;
  /** The month's days they were with the shop: 30 for all of it, and more with days of the month before that nobody paid */
  days: number;
  absentDays: number;
  /** Days of leave without pay; less than nothing gives back those that the month before took too many */
  unpaidDays: number;
  overtimeMinutes: number;
  pieces: number;
  rate: number;
  added: number;
  taken: number;
  advance: { rest: number; monthly: number; agreed: boolean } | null;
  /** The day the insurance's rates are of */
  on: Day;
}

export interface PayFigures {
  basic: number;
  housing: number;
  other: number;
  pieces: number;
  rate: number;
  piecePay: number;
  overtimeMinutes: number;
  overtime: number;
  absentDays: number;
  absence: number;
  unpaidDays: number;
  unpaid: number;
  added: number;
  /** Earned: what comes before anything is taken off for the insurance, an advance or a deduction */
  gross: number;
  insurance: number;
  /** Hundredths of a percent */
  insuranceRate: number;
  instalment: number;
  taken: number;
  net: number;
  /** What the shop pays the insurance besides */
  shopInsurance: number;
  days: number;
  /** More is taken off than half of the wage, which the law forbids: the deduction has to be less */
  tooMuch: boolean;
}

export function payOf(p: PayAsked): PayFigures {
  const part = (amount: number) => Math.round((amount * Math.max(0, p.days)) / MONTH_DAYS);
  const basic = part(p.basic), housing = part(p.housing), other = part(p.other);
  const fixed = basic + housing + other, month = p.basic + p.housing + p.other;
  const lost = (days: number, room: number) => Math.min(room, Math.round((month * days) / MONTH_DAYS));
  const unpaid = lost(p.unpaidDays, fixed), absence = lost(p.absentDays, fixed - unpaid);
  const piecePay = p.kind === 'piece' ? p.pieces * p.rate : 0;
  // Someone paid by the piece is paid for what they make in those hours: more than that is the owner's to add.
  const overtime = p.kind === 'piece' ? 0 : Math.round(((month + p.basic / 2) / MONTH_HOURS) * (p.overtimeMinutes / 60));
  const gross = fixed + piecePay + overtime + p.added - absence - unpaid;
  const gosi = insuranceOf(p.insurance, p.basic, p.housing, p.on);
  const insurance = p.days > 0 ? Math.min(gosi.own, gross) : 0;
  const half = Math.floor(gross / 2);
  const tenth = p.advance?.agreed ? gross : Math.floor(gross / 10);
  const instalment = p.advance ? Math.max(0, Math.min(p.advance.rest, p.advance.monthly, tenth, half - insurance - p.taken)) : 0;
  return {
    basic, housing, other, pieces: p.kind === 'piece' ? p.pieces : 0, rate: p.kind === 'piece' ? p.rate : 0, piecePay, overtimeMinutes: p.overtimeMinutes, overtime, absentDays: p.absentDays, absence,
    unpaidDays: p.unpaidDays, unpaid, added: p.added, gross, insurance, insuranceRate: gosi.ownRate, instalment, taken: p.taken, net: gross - insurance - instalment - p.taken,
    shopInsurance: p.days > 0 ? gosi.shop : 0, days: p.days, tooMuch: p.taken > 0 && insurance + instalment + p.taken > half,
  };
}

/* ------------------------------------------------------------------ The month */

/** The month's days somebody was with the shop, as a month of thirty: all of it, from the day they joined, up to the day they left. */
export function serviceDays(month: Month, joinedOn: Day | null, leftOn: Day | null): number {
  const first = firstOf(month), last = lastOf(month);
  if ((joinedOn && joinedOn > last) || (leftOn && leftOn < first)) return 0;
  const from = joinedOn && joinedOn > first ? Number(joinedOn.slice(8)) : 1;
  const to = leftOn && leftOn < last ? Number(leftOn.slice(8)) : MONTH_DAYS;
  return Math.max(1, Math.min(MONTH_DAYS, to) - from + 1);
}

/**
 * How many thirtieths leave without pay takes of a month: a day of it is one. Away all the days they were with the
 * shop, nothing of them is paid, whatever the month's length; and one day of work is never paid nothing.
 * `service`: thirtieths they were with the shop; `calendar`: those days on the calendar; `away`: the days on leave.
 */
export function unpaidThirtieths(service: number, calendar: number, away: number): number {
  if (!away) return 0;
  return away >= calendar ? service : Math.min(away, Math.max(0, service - 1));
}

/** The last days of a month, when its pay can be agreed to already: what is made after goes to the next. */
export const PAY_EARLY = 7;

export function mayApprove(month: Month, today: Day): boolean {
  const from = new Date(Date.parse(`${lastOf(month)}T00:00:00Z`) - (PAY_EARLY - 1) * 86_400_000).toISOString().slice(0, 10);
  return today >= from;
}
