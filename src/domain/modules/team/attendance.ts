/**
 * Attendance (decisions 448 to 451): the marks of a day, what they say, and whether a phone is in the shop's
 * zone. A day is judged by the branch's hours; what nobody marked is said as "not checked in", and the owner
 * can put any day right by hand.
 */
import { riyadhMoment, type Day } from '../../calendar';
import type { DayPlan } from './hours';

export const MARKS = ['in', 'out'] as const;
export type MarkKind = (typeof MARKS)[number];

export interface Mark {
  kind: MarkKind;
  at: Date;
}

/**
 * present, late · absent: a working day that is over with nothing marked · missing: today, and it has begun ·
 * waiting: today, and it hasn't · off: a day off · leave: on leave · none: nothing is asked of that day (before
 * the person came or after they left, a day to come, a branch without hours, someone whose attendance isn't followed).
 */
export type DayState = 'present' | 'late' | 'absent' | 'missing' | 'waiting' | 'off' | 'leave' | 'none';

export interface DayRecord {
  day: Day;
  state: DayState;
  inAt: Date | null;
  /** The last time out; null while they are in, or when nobody said it */
  outAt: Date | null;
  /** In now: the last mark is an "in" */
  inNow: boolean;
  /** Minutes after the start, when late */
  late: number;
  /** Minutes worked after the day's end, or on a day off */
  overtime: number;
}

/** Leaving a little late is not overtime. */
export const OVERTIME_FROM = 15;

const MINUTE = 60_000;

export interface DayAsked {
  day: Day;
  plan: DayPlan | null;
  marks: readonly Mark[];
  leave: boolean;
  /** Their attendance is followed, and they worked here that day */
  followed: boolean;
  grace: number;
}

export function dayRecord({ day, plan, marks, leave, followed, grace }: DayAsked, today: Day, now: Date): DayRecord {
  const midnight = riyadhMoment(day).getTime();
  const since = (at: Date) => Math.floor((at.getTime() - midnight) / MINUTE);
  const sorted = [...marks].sort((a, b) => a.at.getTime() - b.at.getTime());
  const first = sorted.find((m) => m.kind === 'in') ?? null;
  const last = sorted.at(-1) ?? null;
  const outAt = last?.kind === 'out' ? last.at : null;
  const start = plan?.stretches[0]?.start ?? null, end = plan?.stretches.at(-1)?.end ?? null;
  const base: DayRecord = { day, state: 'none', inAt: first?.at ?? null, outAt, inNow: last?.kind === 'in' && day >= today, late: 0, overtime: 0 };
  if (first) {
    const lateBy = !plan || plan.off || leave || start === null ? 0 : since(first.at) - start;
    return { ...base, state: lateBy > grace ? 'late' : 'present', late: lateBy > grace ? lateBy : 0, overtime: overtimeOf(sorted, plan, end, since) };
  }
  if (leave) return { ...base, state: 'leave' };
  if (!followed || !plan || day > today) return base;
  if (plan.off) return { ...base, state: 'off' };
  if (day < today) return { ...base, state: 'absent' };
  return { ...base, state: start !== null && since(now) > start + grace ? 'missing' : 'waiting' };
}

/** What was worked past the day's end; on a day off, all of it. Only where the way out was marked. */
function overtimeOf(marks: readonly Mark[], plan: DayPlan | null, end: number | null, since: (at: Date) => number): number {
  if (!plan) return 0;
  let minutes = 0, cameIn: number | null = null;
  for (const m of marks) {
    if (m.kind === 'in') cameIn ??= since(m.at);
    else if (cameIn !== null) {
      const from = plan.off || end === null ? cameIn : Math.max(cameIn, end);
      minutes += Math.max(0, since(m.at) - from);
      cameIn = null;
    }
  }
  return minutes >= OVERTIME_FROM ? minutes : 0;
}

/** The working day a mark belongs to: a shift that goes past midnight is the day's before. */
export function dayOfMark(at: Date, calendarDay: Day, before: { day: Day; plan: DayPlan | null }): Day {
  const end = before.plan?.off ? null : (before.plan?.stretches.at(-1)?.end ?? null);
  if (end === null || end <= 24 * 60) return calendarDay;
  return (at.getTime() - riyadhMoment(before.day).getTime()) / MINUTE <= end ? before.day : calendarDay;
}

/* ------------------------------------------------------------------ The zone */

export interface Spot {
  lat: number;
  lng: number;
}

export const RADIUS_MIN = 30;
export const RADIUS_MAX = 500;
export const RADIUS_DEFAULT = 80;
/** Phones say how sure they are of the place, in metres. Less sure than this says nothing. */
export const ACCURACY_MAX = 200;
/** How much of that uncertainty is given to the worker. */
const ACCURACY_GIVEN = 50;

export function isSpot(spot: Spot): boolean {
  return Number.isFinite(spot.lat) && Number.isFinite(spot.lng) && Math.abs(spot.lat) <= 90 && Math.abs(spot.lng) <= 180;
}

/** Metres between two places, along the ground. */
export function metresBetween(a: Spot, b: Spot): number {
  const rad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat), dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return Math.round(2 * 6_371_000 * Math.asin(Math.min(1, Math.sqrt(h))));
}

export type ZoneAnswer = { ok: true; distance: number } | { ok: false; reason: 'far' | 'unsure'; distance: number };

export function zoneCheck(place: Spot, radius: number, phone: Spot & { accuracy: number }): ZoneAnswer {
  const distance = metresBetween(place, phone);
  if (!(phone.accuracy >= 0) || phone.accuracy > ACCURACY_MAX) return { ok: false, reason: 'unsure', distance };
  return distance <= radius + Math.min(phone.accuracy, ACCURACY_GIVEN) ? { ok: true, distance } : { ok: false, reason: 'far', distance };
}

/** A place typed as "24.7136, 46.6753", or pasted as the address of a page of Google Maps that says it. A short link doesn't. */
export function readSpot(typed: string): Spot | null {
  const text = typed.trim();
  let decoded = text;
  try { decoded = decodeURIComponent(text); } catch { /* typed with a lone % */ }
  const number = '(-?\\d{1,3}\\.\\d{2,})';
  const found = [new RegExp(`!3d${number}!4d${number}`), new RegExp(`@${number},${number}`), new RegExp(`[?&](?:q|query|ll|destination)=${number}\\s*,\\s*\\+?${number}`), new RegExp(`^${number}\\s*[,،]\\s*${number}$`)]
    .map((r) => r.exec(decoded)).find((m) => m !== null);
  if (!found) return null;
  const spot = { lat: Number(found[1]), lng: Number(found[2]) };
  return isSpot(spot) ? spot : null;
}
