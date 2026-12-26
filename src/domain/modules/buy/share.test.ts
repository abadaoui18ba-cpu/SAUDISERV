import { describe, expect, it } from 'vitest';
import { sharesOf, type Bought, type Shares } from './share';

const cloth = (price: number | null, count = 1): Bought => ({ kind: 'cloth', count, price }), thread = (price: number | null, count = 1): Bought => ({ kind: 'supply', count, price });
const shemagh = (price: number | null, count = 1): Bought => ({ kind: 'goods', count, price });
const parts = (over: Partial<Shares>): Shares => ({ cloth: 0, goods: 0, rest: 0, ...over });

describe('what an invoice is for', () => {
  it('is all of one thing when only that was bought, priced or not', () => {
    expect(sharesOf([cloth(80_000, 2)], 160_000)).toEqual(parts({ cloth: 1 }));
    expect(sharesOf([cloth(null), cloth(50_000)], 90_000)).toEqual(parts({ cloth: 1 }));
    expect(sharesOf([shemagh(null, 12)], 90_000)).toEqual(parts({ goods: 1 }));
    expect(sharesOf([thread(null, 10), { kind: 'other', count: 1, price: 40_000 }], 60_000)).toEqual(parts({ rest: 1 }));
  });

  it('is by what each cost, when all of it has a price', () => {
    expect(sharesOf([cloth(75_000), thread(500, 50)], 100_000)).toEqual(parts({ cloth: 0.75, rest: 0.25 }));
    // What the order says is only a measure: the invoice may be dearer.
    expect(sharesOf([cloth(75_000), thread(500, 50)], 120_000)).toEqual(parts({ cloth: 0.75, rest: 0.25 }));
    expect(sharesOf([cloth(50_000), shemagh(2_500, 10), thread(500, 50)], 100_000)).toEqual({ cloth: 0.5, goods: 0.25, rest: 0.25 });
  });

  it('is what the priced ones leave, when only some have a price', () => {
    expect(sharesOf([cloth(75_000), thread(null, 50)], 100_000)).toEqual(parts({ cloth: 0.75, rest: 0.25 }));
    expect(sharesOf([cloth(null), thread(500, 50)], 100_000)).toEqual(parts({ cloth: 0.75, rest: 0.25 }));
    expect(sharesOf([cloth(130_000), thread(null)], 100_000)).toEqual(parts({ cloth: 1 }));
    expect(sharesOf([cloth(null), thread(130_000)], 100_000)).toEqual(parts({ rest: 1 }));
    // Of several without a price, the cloth takes it, then the products.
    expect(sharesOf([cloth(null), cloth(75_000), thread(null)], 100_000)).toEqual(parts({ cloth: 1 }));
    expect(sharesOf([cloth(null), shemagh(null), thread(20_000)], 100_000)).toEqual(parts({ cloth: 0.8, rest: 0.2 }));
    expect(sharesOf([shemagh(null), thread(null), cloth(60_000)], 100_000)).toEqual(parts({ cloth: 0.6, goods: 0.4 }));
  });

  it('isn’t known when nobody knows what was bought', () => {
    expect(sharesOf([], 100_000)).toBeNull();
    expect(sharesOf([{ kind: 'cloth', count: 0, price: 1 }], 100_000)).toBeNull();
    expect(sharesOf([cloth(0), thread(0)], 0)).toEqual(parts({ cloth: 1 }));
  });
});
