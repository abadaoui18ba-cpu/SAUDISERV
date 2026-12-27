/**
 * What somebody is due when they leave (decision 457): the end-of-service award, as the law works it out, and the
 * yearly leave they didn't take. An estimate to be checked before it is paid.
 */
import { daysBetween, type Day } from '../../calendar';

export const LEAVING = ['ended', 'resigned'] as const;
export type Leaving = (typeof LEAVING)[number];

export function isLeaving(value: unknown): value is Leaving {
  return typeof value === 'string' && (LEAVING as readonly string[]).includes(value);
}

export interface ServiceAward {
  /** Years and part of one */
  years: number;
  /** Half a month's wage for each of the first five years, a month's for each after */
  full: number;
  /** All of it, two thirds, a third or nothing, for someone who resigned */
  share: 'all' | 'twoThirds' | 'third' | 'none';
  award: number;
}

export function serviceAward(wage: number, joinedOn: Day, leftOn: Day, why: Leaving): ServiceAward {
  const years = Math.max(0, daysBetween(joinedOn, leftOn) + 1) / 365;
  const full = Math.round(wage * (Math.min(5, years) / 2 + Math.max(0, years - 5)));
  const share = why === 'ended' || years >= 10 ? 'all' : years >= 5 ? 'twoThirds' : years >= 2 ? 'third' : 'none';
  return { years, full, share, award: Math.round(full * { all: 1, twoThirds: 2 / 3, third: 1 / 3, none: 0 }[share]) };
}
