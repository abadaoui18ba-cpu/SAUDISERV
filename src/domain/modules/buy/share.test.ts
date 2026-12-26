import { describe, expect, it } from 'vitest';
import { clothShare, type Bought } from './share';

const cloth = (price: number | null, count = 1): Bought => ({ kind: 'cloth', count, price }), thread = (price: number | null, count = 1): Bought => ({ kind: 'supply', count, price });

describe('how much of an invoice is cloth', () => {
  it('is all of it, or none, when it is all of a kind, priced or not', () => {
    expect(clothShare([cloth(80_000, 2)], 160_000)).toBe(1);
    expect(clothShare([cloth(null), cloth(50_000)], 90_000)).toBe(1);
    expect(clothShare([thread(null, 10), { kind: 'other', count: 1, price: 40_000 }], 60_000)).toBe(0);
  });

  it('is by what each cost, when all of it has a price', () => {
    expect(clothShare([cloth(75_000), thread(500, 50)], 100_000)).toBe(0.75);
    // What the order says is only a measure: the invoice may be dearer.
    expect(clothShare([cloth(75_000), thread(500, 50)], 120_000)).toBe(0.75);
  });

  it('is what the priced ones leave, when only some have a price', () => {
    expect(clothShare([cloth(75_000), thread(null, 50)], 100_000)).toBe(0.75);
    expect(clothShare([cloth(null), thread(500, 50)], 100_000)).toBe(0.75);
    expect(clothShare([cloth(130_000), thread(null)], 100_000)).toBe(1);
    expect(clothShare([cloth(null), thread(130_000)], 100_000)).toBe(0);
    expect(clothShare([cloth(null), cloth(75_000), thread(null)], 100_000)).toBe(1);
  });

  it('isn’t known when nobody knows what was bought', () => {
    expect(clothShare([], 100_000)).toBeNull();
    expect(clothShare([{ kind: 'cloth', count: 0, price: 1 }], 100_000)).toBeNull();
    expect(clothShare([cloth(0), thread(0)], 0)).toBe(1);
  });
});
