/**
 * Leave (decision 455): the yearly one, which grows day by day, sick leave, leave without pay, and paid leave of
 * another kind. The law's figures: 21 days a year, 30 once somebody has five years in the shop.
 */
import { addDays, daysBetween, isDay, type Day } from '../../calendar';

export const LEAVE_KINDS = ['annual', 'sick', 'unpaid', 'other'] as const;
export type LeaveKind = (typeof LEAVE_KINDS)[number];

export function isLeaveKind(value: unknown): value is LeaveKind {
  return typeof value === 'string' && (LEAVE_KINDS as readonly string[]).includes(value);
}

export const LEAVE_MAX = 120;
/** Sick days in a year that are paid in full; after them the law pays three quarters, then nothing. */
export const SICK_FULL = 30;

export const leaveDays = (l: { fromDay: Day; toDay: Day }): number => daysBetween(l.fromDay, l.toDay) + 1;

export type LeaveProblem = 'invalid' | 'order' | 'long';

export function readLeave(from: string, to: string): { fromDay: Day; toDay: Day } | { problem: LeaveProblem } {
  if (!isDay(from) || !isDay(to)) return { problem: 'invalid' };
  if (to < from) return { problem: 'order' };
  return leaveDays({ fromDay: from, toDay: to }) > LEAVE_MAX ? { problem: 'long' } : { fromDay: from, toDay: to };
}

export const overlaps = (a: { fromDay: Day; toDay: Day }, b: { fromDay: Day; toDay: Day }): boolean => a.fromDay <= b.toDay && b.fromDay <= a.toDay;

/** The day somebody has been here for five years. */
const fiveYears = (joinedOn: Day): Day => {
  const year = Number(joinedOn.slice(0, 4)) + 5, rest = joinedOn.slice(4);
  // Somebody who joined on the 29th of February: that year has none.
  return isDay(`${year}${rest}`) ? `${year}${rest}` : `${year}-03-01`;
};

export const yearlyLeave = (joinedOn: Day, today: Day): number => (today >= fiveYears(joinedOn) ? 30 : 21);

/** The yearly leave earned after `from` and up to `to`, in days and parts of one. */
export function leaveEarned(joinedOn: Day, from: Day, to: Day): number {
  const start = from < joinedOn ? joinedOn : from;
  if (to <= start) return 0;
  const turn = fiveYears(joinedOn);
  const at21 = Math.max(0, daysBetween(start, to < turn ? to : turn)), at30 = Math.max(0, daysBetween(start > turn ? start : turn, to));
  return (at21 * 21 + at30 * 30) / 365;
}

export interface LeaveAccount {
  joinedOn: Day | null;
  /** What was left of it when the shop typed it, and that day; without them it counts from the day they joined */
  opening: { days: number; on: Day } | null;
  /** The yearly leave agreed to */
  taken: readonly { fromDay: Day; toDay: Day }[];
}

/** What is left of the yearly leave today, down to half a day; null when nobody said when they joined. */
export function leaveLeft({ joinedOn, opening, taken }: LeaveAccount, today: Day): number | null {
  if (!joinedOn) return null;
  const from = opening?.on ?? joinedOn;
  const used = taken.filter((l) => l.toDay >= from).reduce((sum, l) => sum + leaveDays({ fromDay: l.fromDay < from ? from : l.fromDay, toDay: l.toDay }), 0);
  return Math.floor(((opening?.days ?? 0) + leaveEarned(joinedOn, from, today) - used) * 2) / 2;
}

/** The days of a stretch that fall in another. */
export function daysWithin(l: { fromDay: Day; toDay: Day }, from: Day, to: Day): Day[] {
  const days: Day[] = [];
  for (let d = l.fromDay < from ? from : l.fromDay; d <= l.toDay && d <= to; d = addDays(d, 1)) days.push(d);
  return days;
}
