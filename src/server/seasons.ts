import 'server-only';
import type { Day } from '@/domain/calendar';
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
