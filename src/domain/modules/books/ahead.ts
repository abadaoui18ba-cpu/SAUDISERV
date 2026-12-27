/** The cash ahead (decision 467): what is known to go out and to come in, in order, and the lowest it leaves the shop with. */
import type { Day } from '../../calendar';

export const AHEAD_DAYS = 45;

export interface Coming {
  day: Day;
  /** More than nothing in, less than nothing out */
  amount: number;
  /** Worked out from what the shop usually does, not from a paper */
  guess: boolean;
}

export type Running<T extends Coming> = T & { rest: number };

/** What each leaves, starting with what there is today; on one day what goes out comes first, so that a tight day shows. */
export function runAhead<T extends Coming>(start: number, coming: readonly T[]): { rows: Running<T>[]; low: { rest: number; day: Day } | null } {
  let rest = start, low: { rest: number; day: Day } | null = null;
  const rows = [...coming].sort((a, b) => a.day.localeCompare(b.day) || a.amount - b.amount).map((c) => {
    rest += c.amount;
    if (!low || rest < low.rest) low = { rest, day: c.day };
    return { ...c, rest };
  });
  return { rows, low };
}
