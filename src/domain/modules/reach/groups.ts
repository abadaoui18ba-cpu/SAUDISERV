/**
 * The groups of the shop's customers (decision 472): worked out from its own orders and
 * measurements, never bought or guessed. A company is in none of them but "everybody".
 */
import { addDays, daysBetween, type Day } from '../../calendar';
import { VALID_DAYS } from '../../measurements';

export const GROUPS = ['eid', 'kids', 'away', 'winter', 'best', 'all'] as const;
export type Group = (typeof GROUPS)[number];

export function isGroup(value: unknown): value is Group {
  return typeof value === 'string' && (GROUPS as readonly string[]).includes(value);
}

/** Without an order for so long, a customer has gone quiet. */
export const AWAY_DAYS = 180;
/** More thobes than this in a year make one of the best customers. */
export const BEST_PIECES = 8;
/** Someone who ordered this lately is served already: no reminder of the season. */
export const LATELY_DAYS = 60;
/** The orders before the last Eid are those of the 60 days before it. */
export const EID_WINDOW_DAYS = 60;
/** The winter's cloth is ordered from the first of October. */
export const WINTER_FROM = '10-01';

/** What the shop knows of a customer, from their orders (cancelled ones and work done again left out). */
export interface Facts {
  company: boolean;
  /** The day of the last order; none for someone who never ordered */
  lastOrder: Day | null;
  /** Orders neither handed over nor cancelled */
  open: number;
  /** Pieces ordered in the last 365 days */
  yearPieces: number;
  /** Ordered in the days before the last Eid al-Fitr */
  beforeEid: boolean;
  /** Ordered winter cloth before this winter; and this winter */
  winterBefore: boolean;
  winterNow: boolean;
  /** Of the children measured here, the day of the oldest of their last measurements */
  kidMeasured: Day | null;
}

/** The first day of the winter that is on, or of the last one. */
export function winterStart(today: Day): Day {
  const year = Number(today.slice(0, 4));
  return today.slice(5) >= WINTER_FROM ? `${year}-${WINTER_FROM}` : `${year - 1}-${WINTER_FROM}`;
}

/** The day by which a child had to be measured last for the measurements to be out of date today (rule 3). */
export const kidsDueBefore = (today: Day): Day => addDays(today, -VALID_DAYS.child);

export function inGroup(group: Group, f: Facts, today: Day): boolean {
  if (group === 'all') return true;
  if (f.company) return false;
  const since = f.lastOrder ? daysBetween(f.lastOrder, today) : null;
  switch (group) {
    case 'eid':
      return f.beforeEid && f.open === 0 && since !== null && since > LATELY_DAYS;
    case 'kids':
      return f.kidMeasured !== null && f.kidMeasured < kidsDueBefore(today);
    case 'away':
      return since !== null && since > AWAY_DAYS && f.open === 0;
    case 'winter':
      return f.winterBefore && !f.winterNow;
    case 'best':
      return f.yearPieces > BEST_PIECES;
  }
}

export const OCCASIONS = ['wedding', 'graduation', 'other'] as const;
export type OccasionKind = (typeof OCCASIONS)[number];

export function isOccasion(value: unknown): value is OccasionKind {
  return typeof value === 'string' && (OCCASIONS as readonly string[]).includes(value);
}

export const OCCASION_NOTE_MAX = 120;
export const OCCASION_PIECES_MAX = 200;
/** An occasion is written down at most so far ahead. */
export const OCCASION_AHEAD_DAYS = 730;
