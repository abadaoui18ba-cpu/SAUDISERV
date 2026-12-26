import { describe, expect, it } from 'vitest';
import { costsAfter, earnedOn } from './cost';

describe('what one costs', () => {
  it('is the average of what was there and what came', () => {
    expect(costsAfter([{ came: 10, had: 0, each: 3_000 }, { came: 10, had: 10, each: 4_000 }, { came: 30, had: 5, each: 5_000 }])).toEqual([3_000, 3_500, 4_786]);
  });

  it('is nothing while nobody knows it, and what comes without a price changes nothing', () => {
    expect(costsAfter([{ came: 10, had: 0, each: null }])).toEqual([null]);
    expect(costsAfter([{ came: 10, had: 0, each: null }, { came: 5, had: 10, each: 2_000 }])).toEqual([null, 2_000]);
    expect(costsAfter([{ came: 10, had: 0, each: 2_000 }, { came: 5, had: 10, each: null }])).toEqual([2_000, 2_000]);
  });

  it('is what was typed, whatever there is', () => {
    expect(costsAfter([{ came: 10, had: 0, each: 3_000 }, { came: null, had: 10, each: 2_500 }, { came: 10, had: 10, each: 3_500 }])).toEqual([3_000, 2_500, 3_000]);
  });

  it('is what came at once when the shelf said less than nothing', () => {
    expect(costsAfter([{ came: null, had: 0, each: 1_000 }, { came: 10, had: -4, each: 2_000 }])).toEqual([1_000, 2_000]);
  });

  it('has nothing of what all went back, but what one costs is known when nothing else says it', () => {
    expect(costsAfter([{ came: 10, had: 0, each: 3_000 }, { came: 0, had: 10, each: 9_000 }, { came: 10, had: 10, each: 4_000 }])).toEqual([3_000, 3_000, 3_500]);
    expect(costsAfter([{ came: 0, had: 0, each: 3_000 }, { came: 5, had: 0, each: 4_000 }])).toEqual([3_000, 4_000]);
  });

  it('leaves what the shop earns, before VAT', () => {
    expect(earnedOn(11_500, 6_000, 15)).toBe(4_000);
    expect(earnedOn(10_000, 6_000, 0)).toBe(4_000);
    expect(earnedOn(10_000, null, 15)).toBeNull();
  });
});
