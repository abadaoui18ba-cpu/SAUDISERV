/**
 * The days a shop is closed (decision 485): the Eids, the national days, or days of its own. Nobody is absent on
 * them, and what is worked on them is overtime.
 */
import { addDays, daysBetween, isDay, type Day } from '../../calendar';

export const CLOSURES = ['fitr', 'adha', 'national', 'founding', 'other'] as const;
export type ClosureKind = (typeof CLOSURES)[number];

export function isClosure(value: unknown): value is ClosureKind {
  return typeof value === 'string' && (CLOSURES as readonly string[]).includes(value);
}

export interface Closed {
  kind: ClosureKind;
  fromDay: Day;
  toDay: Day;
}

/** The most days at a time. */
export const CLOSED_MAX = 60;

export type ClosedProblem = 'invalid' | 'order' | 'long';

export function readClosed(from: string, to: string): { fromDay: Day; toDay: Day } | { problem: ClosedProblem; field: 'from' | 'to' } {
  if (!isDay(from)) return { problem: 'invalid', field: 'from' };
  if (!isDay(to)) return { problem: 'invalid', field: 'to' };
  if (to < from) return { problem: 'order', field: 'to' };
  return daysBetween(from, to) >= CLOSED_MAX ? { problem: 'long', field: 'to' } : { fromDay: from, toDay: to };
}

/** The holidays from a day to another, as they are usually kept: four days of each Eid, with the day of Arafah before al-Adha. `eids`: the first day of each. */
export function holidays(from: Day, to: Day, eids: readonly { eid: 'fitr' | 'adha'; day: Day }[]): Closed[] {
  const all: Closed[] = eids.map(({ eid, day }) => (eid === 'fitr' ? { kind: 'fitr', fromDay: day, toDay: addDays(day, 3) } : { kind: 'adha', fromDay: addDays(day, -1), toDay: addDays(day, 2) }));
  for (let year = Number(from.slice(0, 4)); year <= Number(to.slice(0, 4)); year++) {
    all.push({ kind: 'founding', fromDay: `${year}-02-22`, toDay: `${year}-02-22` }, { kind: 'national', fromDay: `${year}-09-23`, toDay: `${year}-09-23` });
  }
  return all.filter((c) => c.toDay >= from && c.fromDay <= to).sort((a, b) => a.fromDay.localeCompare(b.fromDay));
}

/** Days that follow each other, as stretches: the 3rd, the 4th and the 5th are one. */
export function stretchesOf(days: readonly Day[]): { fromDay: Day; toDay: Day }[] {
  const stretches: { fromDay: Day; toDay: Day }[] = [];
  for (const day of [...new Set(days)].sort()) {
    const last = stretches.at(-1);
    if (last && addDays(last.toDay, 1) === day) last.toDay = day;
    else stretches.push({ fromDay: day, toDay: day });
  }
  return stretches;
}
