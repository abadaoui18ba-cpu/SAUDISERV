import { describe, expect, it } from 'vitest';
import { breakEven, figuresOf, share } from './month';

describe('from sales to profit', () => {
  const sums = { sales: -100_000, vatOut: -15_000, customers: 115_000, cloth: 2_000, wages: 30_000, insurance: 3_000, rent: 9_500, fees: 500, loss: 1_200, till: -200, owner: 5_000, vatPaid: 9_000 };

  it('takes the costs from the sales before VAT, and nothing of what is only owed or moved', () => {
    expect(figuresOf(sums)).toEqual({ sales: 100_000, cloth: 2_000, wages: 33_000, running: 10_000, losses: 1_000, costs: 46_000, profit: 54_000 });
  });

  it('adds what isn’t written yet for a month that is open', () => {
    expect(figuresOf(sums, { cloth: 18_000, wages: 4_000 })).toMatchObject({ cloth: 20_000, wages: 37_000, profit: 32_000 });
  });

  it('is nothing in a month with nothing in it', () => {
    expect(figuresOf({})).toEqual({ sales: 0, cloth: 0, wages: 0, running: 0, losses: 0, costs: 0, profit: 0 });
  });

  it('gives a part as a whole percentage, and none of nothing', () => {
    expect(share(1, 3)).toBe(33);
    expect(share(-1, 4)).toBe(-25);
    expect(share(1, 0)).toBeNull();
  });
});

describe('the pieces that cover a month', () => {
  it('are its fixed costs over what one piece leaves, rounded up', () => {
    // Ten pieces of 200: 60 of cloth and 30 of sewing each leave 110; 700 of rent take seven of them.
    expect(breakEven({ sales: 2_000, cloth: 600, piecePay: 300, costs: 1_600, pieces: 10 })).toEqual({ fixed: 700, leaves: 110, pieces: 7 });
  });

  it('are none when nothing is fixed, and unknown when a piece leaves nothing or none was made', () => {
    expect(breakEven({ sales: 2_000, cloth: 600, piecePay: 300, costs: 900, pieces: 10 })?.pieces).toBe(0);
    expect(breakEven({ sales: 900, cloth: 600, piecePay: 300, costs: 1_600, pieces: 10 })).toBeNull();
    expect(breakEven({ sales: 0, cloth: 0, piecePay: 0, costs: 1_600, pieces: 0 })).toBeNull();
  });
});
