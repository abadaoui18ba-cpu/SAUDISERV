/**
 * How fast each cloth goes, from the shop's own cuts (decision 417), and what a count or a time switched
 * off leaves to put right.
 */
import type { OnPeriod } from '..';

/** Days without a cut after which a cloth goes slowly, then not at all; the part of all metres cut that makes one fast. */
export const SLOW_DAYS = 14;
export const STILL_DAYS = 30;
export const FAST_SHARE = 0.15;

export const PACES = ['new', 'fast', 'usual', 'slow', 'still'] as const;
export type Pace = (typeof PACES)[number];

/**
 * `idleDays`: since its last cut, or since its first roll came when it was never cut (`everCut`).
 * `share`: its part of the metres cut lately, 0 to 1.
 */
export function paceOf(idleDays: number, share: number, everCut = true): Pace {
  if (idleDays > STILL_DAYS) return 'still';
  if (share > FAST_SHARE) return 'fast';
  if (idleDays > SLOW_DAYS) return 'slow';
  return everCut ? 'usual' : 'new';
}

/** The days looked back on for a cloth's pace, and the least of them it takes to say how long it lasts. */
export const PACE_DAYS = 56;
export const PACE_DAYS_MIN = 14;

/** Of the days looked back on, those the shop has had a cloth: one that came last week has no more to say about its pace. */
export function daysKnown(first: Date, now: Date): number {
  return Math.min(PACE_DAYS, Math.floor((now.getTime() - first.getTime()) / 86_400_000));
}

/** Whole weeks the free cloth lasts at the pace of the last `days`; null when none is free, or when too little was cut, or too recently, to say. */
export function weeksLeft(freeCm: number, cutCm: number, days: number): number | null {
  return freeCm <= 0 || days < PACE_DAYS_MIN || cutCm <= 0 ? null : Math.floor((freeCm * days) / (cutCm * 7));
}

/** Pieces a supply is enough for, at what one takes; null when none comes off by itself. */
export function enoughFor(left: number, perThobe: number): number | null {
  return perThobe > 0 ? Math.floor(left / perThobe) : null;
}

/** The stretches in which the stock was off after having been on: what was cut then isn't in it. */
export function gapsOf(periods: readonly OnPeriod[]): { from: Date; to: Date }[] {
  const sorted = [...periods].sort((a, b) => a.onAt.getTime() - b.onAt.getTime());
  return sorted.flatMap((p, i) => {
    const next = sorted[i + 1];
    return p.offAt && next && next.onAt > p.offAt ? [{ from: p.offAt, to: next.onAt }] : [];
  });
}
