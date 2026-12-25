import { describe, expect, it } from 'vitest';
import { daysKnown, enoughFor, gapsOf, paceOf, weeksLeft } from './pace';

const day = (n: number) => new Date(Date.UTC(2027, 0, n));

describe('how fast a cloth goes', () => {
  it('is said by its last cut and by its part of all that is cut', () => {
    expect([paceOf(2, 0.4), paceOf(2, 0.1), paceOf(15, 0.1), paceOf(31, 0.4), paceOf(20, 0.4)]).toEqual(['fast', 'usual', 'slow', 'still', 'fast']);
    // Never cut: new for as long as nobody could call it slow.
    expect([paceOf(2, 0, false), paceOf(15, 0, false), paceOf(31, 0, false)]).toEqual(['new', 'slow', 'still']);
  });

  it('gives the weeks that are left, once there are two weeks to go by', () => {
    expect(weeksLeft(4000, 8000, 56)).toBe(4);
    expect(weeksLeft(4000, 8000, 13)).toBeNull();
    expect(weeksLeft(4000, 0, 56)).toBeNull();
    expect(weeksLeft(300, 8000, 28)).toBe(0);
    // Nothing free doesn't last at all: "less than a week" would be wrong.
    expect(weeksLeft(0, 8000, 28)).toBeNull();
    // Whole days since its first roll came, and no more than the eight weeks looked back on.
    expect([daysKnown(day(1), day(1)), daysKnown(day(1), day(20)), daysKnown(day(1), day(300))]).toEqual([0, 19, 56]);
  });
});

describe('supplies', () => {
  it('are enough for so many thobes, counted whole', () => {
    expect(enoughFor(620_000, 5_000)).toBe(124);
    expect(enoughFor(999, 1000)).toBe(0);
    expect(enoughFor(310_000, 0)).toBeNull();
  });
});

describe('the time the stock was off', () => {
  it('is what lies between two times it was on', () => {
    expect(gapsOf([{ onAt: day(5), offAt: null }, { onAt: day(1), offAt: day(3) }])).toEqual([{ from: day(3), to: day(5) }]);
    expect(gapsOf([{ onAt: day(1), offAt: null }])).toEqual([]);
    expect(gapsOf([{ onAt: day(1), offAt: day(3) }])).toEqual([]);
    expect(gapsOf([])).toEqual([]);
  });
});
