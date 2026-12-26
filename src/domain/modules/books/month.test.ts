import { describe, expect, it } from 'vitest';
import { breakEven, figuresOf, share } from './month';

describe('from sales to profit', () => {
  const sums = { sales: -100_000, vatOut: -15_000, customers: 115_000, cloth: 2_000, wages: 30_000, insurance: 3_000, rent: 9_500, fees: 500, loss: 1_200, till: -200, owner: 5_000, vatPaid: 9_000 };

  it('takes the costs from the sales before VAT, and nothing of what is only owed or moved', () => {
    expect(figuresOf(sums)).toEqual({ sales: 100_000, cloth: 2_000, goods: 0, wages: 33_000, running: 10_000, losses: 1_000, costs: 46_000, profit: 54_000 });
  });

  it('adds what isn’t written yet for a month that is open', () => {
    expect(figuresOf(sums, { cloth: 18_000, wages: 4_000 })).toMatchObject({ cloth: 20_000, wages: 37_000, profit: 32_000 });
    expect(figuresOf({ ...sums, goods: 700 }, { goods: 1_300, loss: 100 })).toMatchObject({ cloth: 2_000, goods: 2_000, losses: 1_100, costs: 48_100, profit: 51_900 });
  });

  it('is nothing in a month with nothing in it', () => {
    expect(figuresOf({})).toEqual({ sales: 0, cloth: 0, goods: 0, wages: 0, running: 0, losses: 0, costs: 0, profit: 0 });
  });

  it('gives a part as a whole percentage, and none of nothing', () => {
    expect(share(1, 3)).toBe(33);
    expect(share(-1, 4)).toBe(-25);
    expect(share(1, 0)).toBeNull();
  });
});

describe('the pieces that cover a month', () => {
  const month = (sales: number, costs: number, pieces: number, goods = { sales: 0, cost: 0 }) => ({ figures: figuresOf({ sales: -sales, cloth: 600, goods: goods.cost, rent: costs - 600 - goods.cost }), goods: goods.sales, piecePay: 300, pieces });

  it('are its fixed costs over what one piece leaves, rounded up', () => {
    // Ten pieces of 200: 60 of cloth and 30 of sewing each leave 110; 700 of rent take seven of them.
    expect(breakEven(month(2_000, 1_600, 10))).toEqual({ fixed: 700, goods: 0, leaves: 110, pieces: 7 });
  });

  it('are none when nothing is fixed, and unknown when a piece leaves nothing or none was made', () => {
    expect(breakEven(month(2_000, 900, 10))?.pieces).toBe(0);
    expect(breakEven(month(900, 1_600, 10))).toBeNull();
    expect(breakEven(month(0, 1_600, 0))).toBeNull();
  });

  it('are counted after what the products left: the same thobes, and fewer of them to cover the rest', () => {
    // Products for 500 that cost 280 leave 220 of the 700: 480 is left for the pieces, at 110 each.
    expect(breakEven(month(2_500, 1_880, 10, { sales: 500, cost: 280 }))).toEqual({ fixed: 700, goods: 220, leaves: 110, pieces: 5 });
    // Sold for less than they cost, they take more pieces; and with no thobe there is nothing to count in.
    expect(breakEven(month(2_100, 1_880, 10, { sales: 100, cost: 280 }))).toEqual({ fixed: 700, goods: -180, leaves: 110, pieces: 8 });
    expect(breakEven(month(500, 1_880, 0, { sales: 500, cost: 280 }))).toBeNull();
  });
});
