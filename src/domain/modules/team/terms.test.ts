import { describe, expect, it } from 'vitest';
import { heldFrom, sameTerms, startMonths, termsIn, type OldTerms, type PayTerms } from './terms';

const now: PayTerms = { pay: 'month', basic: 3_500_00, housing: 0, other: 0, insurance: 'foreign', rate: null };
const old: OldTerms[] = [{ ...now, basic: 2_500_00, until: '2026-06' }, { ...now, basic: 3_000_00, until: '2026-11' }];

describe('a wage that changes', () => {
  it('leaves each month before it on the wage it was worked for', () => {
    expect(['2026-01', '2026-06', '2026-07', '2026-11', '2026-12', '2027-05'].map((m) => termsIn(now, old, m).basic)).toEqual([2_500_00, 2_500_00, 3_000_00, 3_000_00, 3_500_00, 3_500_00]);
    expect(termsIn(now, old, '2026-11')).not.toHaveProperty('until');
    expect([heldFrom(old), heldFrom([])]).toEqual(['2026-12', null]);
  });

  it('is a change only when something is paid otherwise', () => {
    expect(sameTerms(now, { ...now })).toBe(true);
    expect(sameTerms(now, { ...now, rate: 25_00 })).toBe(true);
    expect(sameTerms({ ...now, pay: 'piece', rate: 20_00 }, { ...now, pay: 'piece', rate: 25_00 })).toBe(false);
    for (const other of [{ basic: 1 }, { housing: 1 }, { other: 1 }, { insurance: 'none' as const }, { pay: 'piece' as const }]) expect(sameTerms(now, { ...now, ...other })).toBe(false);
  });

  it('counts from this month, the next or the one before, never from one whose pay is agreed to', () => {
    expect(startMonths('2026-12', [], [])).toEqual(['2026-12', '2027-01', '2026-11']);
    expect(startMonths('2026-12', ['2026-11'], [])).toEqual(['2026-12', '2027-01']);
    expect(startMonths('2026-12', ['2026-11', '2026-12'], [])).toEqual(['2027-01']);
    // A change that waits for next month is the one the form shows: saving it again doesn't bring it forward.
    expect(startMonths('2026-12', ['2026-11'], [{ ...now, until: '2026-12' }])).toEqual(['2027-01', '2026-12']);
    expect(startMonths('2026-12', [], old)).toEqual(['2026-12', '2027-01', '2026-11']);
  });
});
