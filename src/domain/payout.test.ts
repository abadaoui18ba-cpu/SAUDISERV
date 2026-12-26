import { describe, expect, it } from 'vitest';
import { drawerSource, readAmount, readSource } from './payout';

const TODAY = '2026-12-26', BRANCH = '01900000-0000-7000-8000-000000000001';

describe('money that leaves the shop', () => {
  it('comes from a drawer today, or from the bank or the card on a day of the past two years', () => {
    expect(readSource(drawerSource(BRANCH), '2026-12-01', TODAY)).toEqual({ data: { method: 'cash', branchId: BRANCH, day: TODAY }, problems: {} });
    expect(readSource('bank_transfer', '2026-12-01', TODAY)).toEqual({ data: { method: 'bank_transfer', branchId: null, day: '2026-12-01' }, problems: {} });
    expect(readSource('', '2026-12-01', TODAY).problems).toEqual({ from: 'required' });
    expect(readSource('bank_transfer', '', TODAY).problems).toEqual({ day: 'required' });
    expect(readSource('bank_transfer', '2026-12-27', TODAY).problems).toEqual({ day: 'future' });
    expect(readSource('bank_transfer', '2020-01-01', TODAY).problems).toEqual({ day: 'tooOld' });
  });

  it('is an amount above nothing', () => {
    expect(readAmount('١٬٢٥٠٫٥٠')).toEqual({ amount: 1_250_50 });
    expect(readAmount('')).toMatchObject({ problem: 'required' });
    for (const wrong of ['0', '-3', 'ten']) expect(readAmount(wrong)).toMatchObject({ problem: 'invalid' });
    expect(readAmount('500', 400_00)).toMatchObject({ problem: 'invalid' });
  });
});
