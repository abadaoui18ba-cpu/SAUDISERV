import { describe, expect, it } from 'vitest';
import { byMethod, keptLine, lineOf, readBasket, SALE_LINES_MAX, settle, spread } from './sale';

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

describe('a basket', () => {
  it('has one line for each size', () => {
    expect(readBasket(JSON.stringify([{ s: id(1), q: 2 }, { s: id(2), q: 1 }, { s: id(1), q: 3 }]))).toEqual([{ s: id(1), q: 5 }, { s: id(2), q: 1 }]);
    expect(readBasket('[]')).toEqual([]);
    // More than one sale takes is still a basket: whoever sells it says so.
    expect(readBasket(JSON.stringify(Array.from({ length: SALE_LINES_MAX + 1 }, (_, i) => ({ s: id(i), q: 1 }))))).toHaveLength(SALE_LINES_MAX + 1);
  });

  it('is refused when it isn’t one', () => {
    for (const bad of ['', 'x', '{}', '[1]', '[null]', `[{"s":"x","q":1}]`, `[{"s":"${id(1)}","q":0}]`, `[{"s":"${id(1)}","q":1.5}]`, `[{"s":"${id(1)}","q":"1"}]`, `[{"s":"${id(1)}","q":50001}]`]) expect(readBasket(bad), bad).toBeNull();
  });
});

describe('a line', () => {
  it('is so many pieces, or one length of cloth at the price of its metres', () => {
    expect(lineOf(12_500, 2, 'piece')).toEqual({ quantity: 2, unitPrice: 12_500, total: 25_000 });
    expect(lineOf(4_500, 350, 'metre')).toEqual({ quantity: 1, unitPrice: 15_750, total: 15_750 });
  });
});

describe('an amount off the sale', () => {
  it('is shared over the lines to the halala', () => {
    expect(spread(1_000, [10_000, 10_000, 10_000])).toEqual([334, 333, 333]);
    expect(spread(500, [7_500, 2_500])).toEqual([375, 125]);
    expect(spread(0, [100, 200])).toEqual([0, 0]);
  });

  it('never takes more off a line than it comes to', () => {
    for (const [discount, totals] of [[99, [1, 1, 98]], [2, [1, 1, 1]], [7, [3, 0, 5]], [299, [100, 100, 100]]] as const) {
      const cuts = spread(discount, totals);
      expect(cuts.reduce((a, b) => a + b, 0)).toBe(discount);
      cuts.forEach((c, i) => expect(c).toBeLessThanOrEqual(totals[i] ?? 0));
    }
  });
});

describe('what comes back', () => {
  it('leaves the rest at the price it was sold at', () => {
    expect(keptLine({ quantity: 3, unitPrice: 10_000, discount: 1_000 }, 1)).toEqual({ quantity: 2, discount: 667, total: 19_333 });
    expect(keptLine({ quantity: 3, unitPrice: 10_000, discount: 1_000 }, 3)).toEqual({ quantity: 0, discount: 0, total: 0 });
    expect(keptLine({ quantity: 3, unitPrice: 10_000, discount: 0 }, 0)).toEqual({ quantity: 3, discount: 0, total: 30_000 });
  });

  it('carries what was paid over to what stays, and gives back the rest', () => {
    expect(settle([{ method: 'mada', amount: 30_000 }], 18_000)).toEqual({ carried: [{ method: 'mada', amount: 18_000 }], back: 12_000, due: 0, backBy: 'mada' });
    expect(settle([{ method: 'cash', amount: 30_000 }], 0)).toEqual({ carried: [], back: 30_000, due: 0, backBy: 'cash' });
    expect(settle([{ method: 'cash', amount: 30_000 }], 30_000)).toEqual({ carried: [{ method: 'cash', amount: 30_000 }], back: 0, due: 0, backBy: null });
  });

  it('asks for the difference when what is taken instead costs more', () => {
    expect(settle([{ method: 'mada', amount: 30_000 }], 35_000)).toEqual({ carried: [{ method: 'mada', amount: 30_000 }], back: 0, due: 5_000, backBy: null });
    expect(settle([{ method: 'mada', amount: 20_000 }, { method: 'cash', amount: 10_000 }], 25_000)).toEqual({
      carried: [{ method: 'mada', amount: 20_000 }, { method: 'cash', amount: 5_000 }], back: 5_000, due: 0, backBy: 'cash',
    });
  });

  it('counts what was put right of a payment', () => {
    expect(byMethod([{ method: 'cash', amount: 30_000 }, { method: 'cash', amount: -30_000 }, { method: 'mada', amount: 30_000 }])).toEqual([{ method: 'mada', amount: 30_000 }]);
  });
});
