import { describe, expect, it } from 'vitest';
import { quarterOf } from '../../calendar';
import { parseQuarter, quarterAfter, quarterBefore, quarterKey, quarterToFile, returnDue, returnOf, returnSoon } from './vat';

describe('the return of a quarter', () => {
  it('is due by the last day of the month after it', () => {
    expect(returnDue(quarterOf('2026-12-26'))).toBe('2027-01-31');
    expect(returnDue(quarterOf('2026-02-01'))).toBe('2026-04-30');
  });

  it('is the VAT of the sales less that of the purchases, whichever is more', () => {
    expect(returnOf({ amount: -15_000, base: -100_000 }, { amount: 6_000, base: 40_000 })).toEqual({ sales: { net: 100_000, vat: 15_000 }, purchases: { net: 40_000, vat: 6_000 }, due: 9_000 });
    expect(returnOf({ amount: 0, base: 0 }, { amount: 6_000, base: 40_000 }).due).toBe(-6_000);
  });

  it('waits until its day has passed; then the one that runs is shown', () => {
    expect(quarterKey(quarterToFile('2027-01-10'))).toBe('2026-4');
    expect(quarterKey(quarterToFile('2027-01-31'))).toBe('2026-4');
    expect(quarterKey(quarterToFile('2027-02-01'))).toBe('2027-1');
  });

  it('is said on the dashboard in its last three weeks', () => {
    expect(returnSoon('2027-01-09')).toBeNull();
    expect(returnSoon('2027-01-10')).toMatchObject({ year: 2026, n: 4 });
    expect(returnSoon('2027-01-31')).toMatchObject({ year: 2026, n: 4 });
    expect(returnSoon('2027-02-01')).toBeNull();
  });
});

describe('a quarter in an address', () => {
  it('is read back, and nothing else is', () => {
    expect(parseQuarter('2026-1')).toEqual(quarterOf('2026-03-31'));
    expect(parseQuarter('2026-4')).toEqual(quarterOf('2026-10-01'));
    for (const x of ['2026-5', '2026-0', '26-1', '2026-01', '', '2026-1 ']) expect(parseQuarter(x)).toBeNull();
  });

  it('has one before and one after', () => {
    const q = quarterOf('2026-12-26');
    expect([quarterKey(quarterBefore(q)), quarterKey(quarterAfter(q))]).toEqual(['2026-3', '2027-1']);
  });
});
