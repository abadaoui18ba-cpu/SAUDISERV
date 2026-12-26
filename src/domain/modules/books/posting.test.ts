import { describe, expect, it } from 'vitest';
import type { LedgerLine } from '../../ledger';
import { difference, writtenOn, type Written } from './posting';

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
  it('is its own while its month is open, and today once it is closed', () => {
    expect(writtenOn('2026-11-30', null, '2026-12-26')).toBe('2026-11-30');
    expect(writtenOn('2026-11-30', '2026-10', '2026-12-26')).toBe('2026-11-30');
    expect(writtenOn('2026-11-30', '2026-11', '2026-12-26')).toBe('2026-12-26');
    expect(writtenOn('2026-09-01', '2026-11', '2026-12-26')).toBe('2026-12-26');
  });
});
