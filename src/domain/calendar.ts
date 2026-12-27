/**
 * Days in Riyadh (decision 17: Gregorian dates, Asia/Riyadh time) and the shop's working week
 * (decision 6: work days are counted on the shop's week, Saturday to Thursday by default).
 *
 * A day is an ISO date, "2026-12-19": a promised date or a fitting day is a day in Riyadh, and
 * as a string no time zone can move it. Riyadh is UTC+3 all year (no daylight saving).
 */
import { toLatinDigits } from './phone';

export type Day = string;

/** 0 = Sunday … 6 = Saturday, as Date.getUTCDay(). */
export type Weekday = 0 | 1 | 2 | 3 | 4 | 5 | 6;

/** The Saudi week, Saturday first, for showing the working days. */
export const WEEK: readonly Weekday[] = [6, 0, 1, 2, 3, 4, 5];

const RIYADH_OFFSET_MS = 3 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

const pad = (n: number) => String(n).padStart(2, '0');

function utcDay(day: Day): number {
  const [y, m, d] = day.split('-').map(Number) as [number, number, number];
  return Date.UTC(y, m - 1, d);
}

function fromUtc(ms: number): Day {
  const date = new Date(ms);
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`;
}

export function isDay(text: string): text is Day {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return false;
  return fromUtc(utcDay(text)) === text;
}

/** The day it is in Riyadh at that moment. */
export function riyadhDay(at: Date): Day {
  return fromUtc(at.getTime() + RIYADH_OFFSET_MS);
}

/** The time of day in Riyadh, "17:05". */
export function riyadhTime(at: Date): string {
  const local = new Date(at.getTime() + RIYADH_OFFSET_MS);
  return `${pad(local.getUTCHours())}:${pad(local.getUTCMinutes())}`;
}

/** The moment a day and a time of day in Riyadh begin. */
export function riyadhMoment(day: Day, time = '00:00'): Date {
  const [h, m] = time.split(':').map(Number) as [number, number];
  return new Date(utcDay(day) + (h * 60 + m) * 60_000 - RIYADH_OFFSET_MS);
}

export function addDays(day: Day, n: number): Day {
  return fromUtc(utcDay(day) + n * DAY_MS);
}

/** "2026-12" */
export type Month = string;

export const isMonth = (text: string): text is Month => /^20\d\d-(0[1-9]|1[0-2])$/.test(text);
export const monthOf = (day: Day): Month => day.slice(0, 7);
export const firstOf = (month: Month): Day => `${month}-01`;
export const lastOf = (month: Month): Day => addDays(firstOf(monthAfter(month)), -1);
/** The month so many months after another; before it, with less than nothing. */
export function monthAfter(month: Month, n = 1): Month {
  const at = Number(month.slice(0, 4)) * 12 + Number(month.slice(5)) - 1 + n;
  return `${Math.floor(at / 12)}-${String((at % 12) + 1).padStart(2, '0')}`;
}

export interface Quarter {
  year: number;
  /** 1 to 4 */
  n: number;
  /** Its first day, and its last */
  from: Day;
  to: Day;
}

/** The quarter of the year a day is in, as most shops file their VAT; `back`: that many quarters before it. */
export function quarterOf(day: Day, back = 0): Quarter {
  const [y, m] = day.split('-').map(Number) as [number, number];
  const index = y * 4 + Math.floor((m - 1) / 3) - back;
  const year = Math.floor(index / 4);
  const n = (index % 4) + 1;
  const first = (q: number) => fromUtc(Date.UTC(year, (q - 1) * 3, 1));
  return { year, n, from: first(n), to: addDays(first(n + 1), -1) };
}

/** How many days from one day to another: 1 from today to tomorrow, −1 to yesterday. */
export function daysBetween(from: Day, to: Day): number {
  return Math.round((utcDay(to) - utcDay(from)) / DAY_MS);
}

export function weekdayOf(day: Day): Weekday {
  return new Date(utcDay(day)).getUTCDay() as Weekday;
}

/**
 * The n-th working day after a day (n = 0 is the day itself). A shop works at least one day a
 * week; without any, every day counts.
 */
export function addWorkDays(from: Day, n: number, workDays: readonly Weekday[]): Day {
  const works = (d: Day) => workDays.length === 0 || workDays.includes(weekdayOf(d));
  let day = from;
  for (let remaining = n; remaining > 0; ) {
    day = addDays(day, 1);
    if (works(day)) remaining--;
  }
  return day;
}

/** A time of day as the time field or a person types it: "17:00", "5:30", Arabic digits; null otherwise. */
export function parseTime(typed: string): string | null {
  const match = /^(\d{1,2})[:.٫](\d{2})$/.exec(toLatinDigits(typed).trim());
  if (!match) return null;
  const h = Number(match[1]);
  const m = Number(match[2]);
  return h <= 23 && m <= 59 ? `${pad(h)}:${pad(m)}` : null;
}
