import { describe, expect, it } from 'vitest';
import type { LedgerLine } from '../../ledger';
import { corrections, difference, type Written } from './posting';

const want: LedgerLine[] = [{ account: 'rent', amount: 8_000, branchId: 'b1' }, { account: 'vatIn', amount: 1_200, base: 8_000 }, { account: 'bank', amount: -9_200 }];
const have: Written[] = [{ account: 'rent', amount: 8_000, base: 0, branchId: 'b1' }, { account: 'vatIn', amount: 1_200, base: 8_000, branchId: null }, { account: 'bank', amount: -9_200, base: 0, branchId: null }];

describe('what is written of a paper', () => {
  it('is all of it the first time, and nothing when it is told again', () => {
    expect(difference(want, [])).toEqual(have);
    expect(difference(want, have)).toEqual([]);
  });

  it('is what changed since', () => {
    const now: LedgerLine[] = [{ account: 'rent', amount: 9_000, branchId: 'b1' }, { account: 'vatIn', amount: 1_350, base: 9_000 }, { account: 'bank', amount: -10_350 }];
    expect(difference(now, have)).toEqual([
      { account: 'rent', branchId: 'b1', amount: 1_000, base: 0 }, { account: 'vatIn', branchId: null, amount: 150, base: 1_000 }, { account: 'bank', branchId: null, amount: -1_150, base: 0 },
    ]);
  });

  it('is the opposite once it is taken out, and nothing the second time', () => {
    const back = difference([], have);
    expect(back.map((l) => [l.account, l.amount, l.base])).toEqual([['rent', -8_000, 0], ['vatIn', -1_200, -8_000], ['bank', 9_200, 0]]);
    expect(difference([], [...have, ...back])).toEqual([]);
  });

  it('moves between showrooms as two lines, and always adds up to nothing', () => {
    const moved = difference([{ account: 'rent', amount: 8_000, branchId: 'b2' }, ...want.slice(1)], have);
    expect(moved.map((l) => [l.branchId, l.amount])).toEqual([['b2', 8_000], ['b1', -8_000]]);
    expect(moved.reduce((s, l) => s + l.amount, 0)).toBe(0);
  });
});

describe('the day it is written on', () => {
  const today = '2026-12-26', MAY = '2026-05-10', JUNE = '2026-06-03';
  type Line = Written & { day: string };
  /** The ledger after what is written now. */
  const after = (lines: readonly Line[], day: string | null, closed: string | null, of = want, on = today): Line[] =>
    [...lines, ...corrections(day === null ? null : { day, lines: of }, lines, closed, on).flatMap((d) => d.lines.map((l) => ({ ...l, day: d.day })))];
  /** What it says of the rent on each day; and what it says on each always adds up to nothing. */
  const rent = (lines: readonly Line[]) => {
    const days = [...new Set(lines.map((l) => l.day))].sort();
    for (const d of days) expect(lines.filter((l) => l.day === d).reduce((s, l) => s + l.amount, 0), d).toBe(0);
    return Object.fromEntries(days.flatMap((d) => { const sum = lines.filter((l) => l.day === d && l.account === 'rent').reduce((s, l) => s + l.amount, 0); return sum ? [[d, sum]] : []; }));
  };
  const dearer: LedgerLine[] = [{ account: 'rent', amount: 9_000, branchId: 'b1' }, { account: 'vatIn', amount: 1_350, base: 9_000 }, { account: 'bank', amount: -10_350 }];

  it('is its own, and its own again when the day was put right', () => {
    const first = after([], MAY, null);
    expect(rent(first)).toEqual({ [MAY]: 8_000 });
    const moved = after(first, JUNE, null);
    expect(rent(moved)).toEqual({ [JUNE]: 8_000 });
    // The VAT goes with it, with what it is worked out on.
    expect(moved.filter((l) => l.day === MAY && l.account === 'vatIn').reduce((s, l) => s + l.base, 0)).toBe(0);
    expect(moved.filter((l) => l.day === JUNE && l.account === 'vatIn')).toMatchObject([{ amount: 1_200, base: 8_000 }]);
    expect(rent(after(moved, JUNE, null, dearer))).toEqual({ [JUNE]: 9_000 });
    expect(rent(after(moved, MAY, null))).toEqual({ [MAY]: 8_000 });
    expect(rent(after(moved, null, null))).toEqual({});
  });

  it('is today for what is learned of a closed month, which stays as it was', () => {
    // A paper of a closed month that nobody had told, one of it that was put right, and one taken out.
    expect(rent(after([], MAY, '2026-05'))).toEqual({ [today]: 8_000 });
    const given = after([], MAY, null);
    expect(rent(after(given, MAY, '2026-05', dearer))).toEqual({ [MAY]: 8_000, [today]: 1_000 });
    expect(rent(after(given, null, '2026-05'))).toEqual({ [MAY]: 8_000, [today]: -8_000 });
    expect(rent(after(given, null, '2026-04'))).toEqual({});
  });

  it('is between the two when one of them is closed', () => {
    const given = after([], MAY, null);
    // Moved out of a closed month: nothing more counts, and what changed counts on its new day.
    expect(rent(after(given, JUNE, '2026-05'))).toEqual({ [MAY]: 8_000 });
    expect(rent(after(given, JUNE, '2026-05', dearer))).toEqual({ [MAY]: 8_000, [JUNE]: 1_000 });
    // Moved into one: it stays where it counted.
    expect(rent(after(after([], JUNE, null), MAY, '2026-05'))).toEqual({ [JUNE]: 8_000 });
    // Its month opened again: it is on its own day.
    const put = after(given, JUNE, '2026-05', dearer);
    expect(rent(after(put, JUNE, null, dearer))).toEqual({ [JUNE]: 9_000 });
  });

  it('leaves its own day when it is taken out, though it was once in a month closed since', () => {
    const moved = after(after([], MAY, null), JUNE, null);
    expect(rent(after(moved, null, '2026-05'))).toEqual({});
  });

  it('is written once, however often it is told', () => {
    for (const closed of [null, '2026-05', '2026-06', '2026-11']) {
      for (const day of [MAY, JUNE, null]) {
        for (const from of [[], after([], MAY, null), after(after([], MAY, null), JUNE, null), after(after([], MAY, null), JUNE, '2026-05', dearer)]) {
          const once = after(from, day, closed, dearer);
          expect(corrections(day === null ? null : { day, lines: dearer }, once, closed, today), `${closed} ${day}`).toEqual([]);
          rent(once);
        }
      }
    }
  });
});
