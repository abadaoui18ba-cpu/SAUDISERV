import { describe, expect, it } from 'vitest';
import { daysWithin, leaveDays, leaveEarned, leaveLeft, overlaps, readLeave, yearlyLeave } from './leave';
import { paperState } from './papers';

describe('leave', () => {
  it('reads a stretch of days, both of its ends in it', () => {
    expect(readLeave('2026-12-20', '2026-12-24')).toEqual({ fromDay: '2026-12-20', toDay: '2026-12-24' });
    expect(leaveDays({ fromDay: '2026-12-20', toDay: '2026-12-24' })).toBe(5);
    expect(readLeave('2026-12-24', '2026-12-20')).toEqual({ problem: 'order' });
    expect(readLeave('2026-12-24', '')).toEqual({ problem: 'invalid' });
    expect(readLeave('2026-01-01', '2026-12-31')).toEqual({ problem: 'long' });
  });

  it('knows two that cross, and the days of one that fall in a month', () => {
    const a = { fromDay: '2026-11-28', toDay: '2026-12-02' };
    expect(overlaps(a, { fromDay: '2026-12-02', toDay: '2026-12-05' })).toBe(true);
    expect(overlaps(a, { fromDay: '2026-12-03', toDay: '2026-12-05' })).toBe(false);
    expect(daysWithin(a, '2026-12-01', '2026-12-31')).toEqual(['2026-12-01', '2026-12-02']);
  });

  it('grows by 21 days a year, and 30 once somebody has five years', () => {
    expect([yearlyLeave('2021-12-27', '2026-12-26'), yearlyLeave('2021-12-26', '2026-12-26')]).toEqual([21, 30]);
    expect(leaveEarned('2026-01-01', '2026-01-01', '2027-01-01')).toBe(21);
    expect(leaveEarned('2020-01-01', '2026-01-01', '2027-01-01')).toBe(30);
    // Half a year on each side of the fifth.
    expect(leaveEarned('2021-07-02', '2026-01-01', '2026-12-31')).toBeCloseTo((182 * 21 + 182 * 30) / 365, 5);
    expect(leaveEarned('2020-02-29', '2025-03-01', '2026-03-01')).toBe(30);
  });

  it('says what is left, from the day they joined or from the days the shop typed', () => {
    expect(leaveLeft({ joinedOn: null, opening: null, taken: [] }, '2026-12-26')).toBeNull();
    expect(leaveLeft({ joinedOn: '2026-01-01', opening: null, taken: [{ fromDay: '2026-06-01', toDay: '2026-06-07' }] }, '2027-01-01')).toBe(14);
    expect(leaveLeft({ joinedOn: '2020-01-01', opening: { days: 12.5, on: '2026-12-01' }, taken: [{ fromDay: '2026-11-25', toDay: '2026-12-03' }] }, '2026-12-01')).toBe(9.5);
    // One that was over before the days were typed is in them already.
    expect(leaveLeft({ joinedOn: '2020-01-01', opening: { days: 12.5, on: '2026-12-01' }, taken: [{ fromDay: '2026-11-01', toDay: '2026-11-20' }] }, '2026-12-01')).toBe(12.5);
  });
});

describe('a paper’s days', () => {
  it('ended, ends within a month, within two, or later', () => {
    const today = '2026-12-26';
    expect(['2026-12-25', '2026-12-26', '2027-01-25', '2027-01-26', '2027-02-24', '2027-02-25'].map((d) => paperState(d, today))).toEqual(['ended', 'soon', 'soon', 'near', 'near', 'fine']);
  });
});
