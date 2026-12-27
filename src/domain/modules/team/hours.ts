/**
 * A branch's working hours (decision 449): the periods of an ordinary day and of a day of Ramadan, and the days
 * off. Lateness is judged against them, and what is worked after them is overtime. The law's limits are said, not
 * enforced: eight hours a day, six in Ramadan for Muslims, and no more than five without a break.
 */
import { parseTime, weekdayOf, type Day, type Weekday } from '../../calendar';

/** "08:00" to "12:00"; one that ends before it starts goes past midnight. */
export interface Period {
  from: string;
  to: string;
}

export interface PlaceHours {
  periods: readonly Period[];
  /** Null: as on ordinary days */
  ramadan: readonly Period[] | null;
  offDays: readonly Weekday[];
  /** Minutes after the start that aren't late yet */
  grace: number;
}

/** The hours a branch had up to a day, before they were changed. */
export interface OldHours extends PlaceHours {
  until: Day;
}

/** The hours of a day: those that were changed after it, or today's. `old` is in the order of its days. */
export const hoursOn = (now: PlaceHours | null, old: readonly OldHours[], day: Day): PlaceHours | null => old.find((o) => o.until >= day) ?? now;

/** The periods of a day: Ramadan's, where the branch keeps others then. */
export const periodsOn = (hours: PlaceHours, ramadan: boolean): readonly Period[] => (ramadan && hours.ramadan) || hours.periods;

export const sameHours = (a: PlaceHours, b: PlaceHours): boolean => {
  const periods = (list: readonly Period[] | null) => list?.map((p) => `${p.from}-${p.to}`).join() ?? 'none';
  return periods(a.periods) === periods(b.periods) && periods(a.ramadan) === periods(b.ramadan) && [...a.offDays].sort().join() === [...b.offDays].sort().join() && a.grace === b.grace;
};

export const PERIODS_MAX = 2;
export const GRACE_MAX = 60;
export const GRACE_DEFAULT = 10;
const DAY = 24 * 60;

const minutesAt = (time: string): number => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));

/** A period in minutes from the day's midnight; past the next midnight it goes on counting. */
export interface Stretch {
  start: number;
  end: number;
}

export function stretchOf(p: Period): Stretch {
  const start = minutesAt(p.from), end = minutesAt(p.to);
  return { start, end: end > start ? end : end + DAY };
}

export const minutesIn = (periods: readonly Period[]): number => periods.reduce((sum, p) => { const s = stretchOf(p); return sum + s.end - s.start; }, 0);

export type PeriodsProblem = 'required' | 'invalid' | 'overlap';

/** The periods as typed, in the order of the day; an empty pair isn't one. */
export function readPeriods(typed: readonly Period[], mayBeEmpty = false): { periods: Period[] } | { problem: PeriodsProblem } {
  const periods: Period[] = [];
  for (const p of typed) {
    if (!p.from.trim() && !p.to.trim()) continue;
    const from = parseTime(p.from), to = parseTime(p.to);
    if (!from || !to || from === to) return { problem: 'invalid' };
    periods.push({ from, to });
  }
  if (!periods.length) return mayBeEmpty ? { periods } : { problem: 'required' };
  if (periods.length > PERIODS_MAX) return { problem: 'invalid' };
  periods.sort((a, b) => a.from.localeCompare(b.from));
  const stretches = periods.map(stretchOf);
  if (stretches.some((s, i) => i > 0 && s.start < (stretches[i - 1]?.end ?? 0)) || (stretches.at(-1)?.end ?? 0) - (stretches[0]?.start ?? 0) > DAY) return { problem: 'overlap' };
  return { periods };
}

/** What the law says about such a day, for the owner to see: longer than the day it allows, or too long without a break. */
export function hoursNotes(periods: readonly Period[], ramadan: boolean): ('long' | 'straight')[] {
  const notes: ('long' | 'straight')[] = [];
  if (minutesIn(periods) > (ramadan ? 6 : 8) * 60) notes.push('long');
  if (periods.map(stretchOf).some((s) => s.end - s.start > 5 * 60)) notes.push('straight');
  return notes;
}

/** A day at the branch: off, or its stretches of work. Null: the shop hasn't said its hours. */
export interface DayPlan {
  off: boolean;
  stretches: Stretch[];
}

export function planOf(hours: PlaceHours | null, day: Day, ramadan: boolean): DayPlan | null {
  if (!hours) return null;
  return { off: hours.offDays.includes(weekdayOf(day)), stretches: periodsOn(hours, ramadan).map(stretchOf) };
}
