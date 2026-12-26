/**
 * The workshop before Eid (decision 473): what it can still sew, what is promised and what is still
 * to come; and the last day the shop takes an order for Eid.
 */
import { addDays, addWorkDays, daysBetween, weekdayOf, type Day, type Weekday } from '../../calendar';

export const EIDS = ['fitr', 'adha'] as const;
export type Eid = (typeof EIDS)[number];

/** The page is about an Eid from so many days before it: earlier than that, nobody plans for it. */
export const SEASON_DAYS = 120;
/** The last pieces are sewn two days before Eid: the last one is for ironing and handing over. */
export const SEWN_BEFORE_DAYS = 2;
/** Last year's orders, and a tenth more. */
export const GROWTH_PERCENT = 10;
/** How many days before Eid the shop may stop taking its orders, as the page offers them. */
export const LAST_DAY_CHOICES = [5, 7, 10, 14, 20] as const;
/** The most pieces an owner may say are still to come. */
export const EXPECTED_MAX = 20_000;

/** The Eid ahead of us, the soonest; its day may still move by one with the moon. */
export function nextEid(days: readonly { eid: Eid; day: Day }[], today: Day): { eid: Eid; day: Day } | null {
  return days.filter((d) => d.day > today).sort((a, b) => (a.day < b.day ? -1 : 1))[0] ?? null;
}

/** The working days from today to a day, both counted. */
export function workDaysTo(today: Day, last: Day, week: readonly Weekday[]): number {
  let days = 0;
  for (let day = today; day <= last; day = addDays(day, 1)) if (week.length === 0 || week.includes(weekdayOf(day))) days++;
  return days;
}

export interface SeasonInput {
  today: Day;
  eid: Day;
  week: readonly Weekday[];
  /** The tailors' pieces a day, all together; 0 when the shop hasn't said */
  perDay: number;
  /** Pieces promised before Eid that aren't sewn yet */
  booked: number;
  /** Pieces still to come: what the owner said, or last year's */
  toCome: number | null;
}

export interface SeasonPlan {
  /** Working days left to sew in */
  days: number;
  /** What the workshop can sew in them */
  capacity: number;
  booked: number;
  toCome: number | null;
  /** Capacity less what is promised and to come: less than nothing when it is too much; null while either isn't known */
  spare: number | null;
  /** What it can still take, whatever comes */
  room: number;
  /** At the pace of what is to come, the day the workshop is full; null when it isn't before Eid */
  fullOn: Day | null;
}

export function seasonPlan(input: SeasonInput): SeasonPlan {
  const { today, eid, week, perDay, booked, toCome } = input;
  const last = addDays(eid, -SEWN_BEFORE_DAYS), days = workDaysTo(today, last, week), capacity = days * perDay;
  const room = Math.max(0, capacity - booked), known = perDay > 0 && toCome !== null;
  const spare = known ? capacity - booked - toCome : null;
  // What is to come arrives evenly from today: the workshop is full once its room is gone.
  const span = Math.max(0, daysBetween(today, last));
  const fullOn = spare !== null && spare < 0 && toCome ? addDays(today, Math.floor((room / toCome) * span)) : null;
  return { days, capacity, booked, toCome, spare, room, fullOn };
}

/** Last year's pieces from the same distance to Eid until it, and a tenth more; null when the shop had none in Khayt then. */
export const fromLastYear = (pieces: number): number | null => (pieces > 0 ? Math.round((pieces * (100 + GROWTH_PERCENT)) / 100) : null);

/** The last day is a day from today on, before Eid. */
export function checkLastDay(day: Day, today: Day, eid: Day): 'ok' | 'past' | 'afterEid' {
  if (day < today) return 'past';
  return day >= eid ? 'afterEid' : 'ok';
}

/** Orders for before Eid are closed for the front desk: the last day has passed, and Eid hasn't come. */
export const eidClosed = (season: { eid: Day; lastDay: Day }, today: Day) => today > season.lastDay && today < season.eid;

/** An occasion's thobes are ready three days before it. */
export const READY_BEFORE_DAYS = 3;

/** The last day to order for an occasion without hurry: so many working days before the day its thobes should be ready. */
export function orderBy(day: Day, workDays: number, week: readonly Weekday[]): Day {
  const ready = addDays(day, -READY_BEFORE_DAYS);
  // addWorkDays goes forward only: the first day from which that many working days still end in time.
  let from = addDays(ready, -workDays);
  while (addWorkDays(from, workDays, week) > ready) from = addDays(from, -1);
  return from;
}
