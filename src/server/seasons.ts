import 'server-only';
import { addDays, type Day } from '@/domain/calendar';
import type { Ramadan } from '@/domain/dashboard';
import { db } from './db';

const dayOf = (date: Date): Day => date.toISOString().slice(0, 10);

/**
 * The Ramadan the dashboard's notice is about: the first whose Eid al-Fitr is still ahead, from
 * the table of Hijri months (the same for every shop; the app only reads it). None when the table
 * has no such year.
 */
export async function upcomingRamadan(today: Day): Promise<Ramadan | null> {
  const eid = await db().hijriMonth.findFirst({ where: { month: 10, startsOn: { gt: new Date(`${today}T00:00:00Z`) } }, orderBy: { startsOn: 'asc' } });
  if (!eid) return null;
  const start = await db().hijriMonth.findUnique({ where: { year_month: { year: eid.year, month: 9 } } });
  return start ? { starts: dayOf(start.startsOn), eid: dayOf(eid.startsOn) } : null;
}

/** An Eid of the calendar: the Hijri year it is in, and its first day (the first of Shawwal, or the tenth of Dhu al-Hijja). */
export interface EidDay {
  year: number;
  eid: 'fitr' | 'adha';
  day: Day;
}

/** The Eids from a day to another, the soonest first; a day of theirs may still move by one with the moon. */
export async function eidDays(from: Day, to: Day): Promise<EidDay[]> {
  const months = await db().hijriMonth.findMany({ where: { month: { in: [10, 12] }, startsOn: { gte: new Date(`${addDays(from, -9)}T00:00:00Z`), lte: new Date(`${to}T00:00:00Z`) } }, orderBy: { startsOn: 'asc' } });
  return months
    .map(({ year, month, startsOn }): EidDay => (month === 10 ? { year, eid: 'fitr', day: dayOf(startsOn) } : { year, eid: 'adha', day: addDays(dayOf(startsOn), 9) }))
    .filter((e) => e.day >= from && e.day <= to);
}

/** The first of Ramadan in a Hijri year; none when the table doesn't have it. */
export async function ramadanOf(year: number): Promise<Day | null> {
  const start = await db().hijriMonth.findUnique({ where: { year_month: { year, month: 9 } } });
  return start ? dayOf(start.startsOn) : null;
}
