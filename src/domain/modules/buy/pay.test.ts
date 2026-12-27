import { describe, expect, it } from 'vitest';
import { drawerSource } from '../../payout';
import { readPay } from './pay';

const TODAY = '2026-12-26';
const pay = { amount: '1,000', from: 'bank_transfer', day: '2026-12-20', note: '' };

describe('a payment to a supplier', () => {
  it('is dated when it was paid, unless it leaves a drawer: that is now', () => {
    expect(readPay(pay, TODAY)).toEqual({ problems: {}, data: { amount: 100_000, method: 'bank_transfer', branchId: null, day: '2026-12-20', note: null } });
    expect(readPay({ ...pay, from: drawerSource('b1'), day: '2026-12-01', note: ' حوالة  12 ' }, TODAY).data).toEqual({ amount: 100_000, method: 'cash', branchId: 'b1', day: TODAY, note: 'حوالة 12' });
    expect(readPay({ ...pay, from: 'cash' }, TODAY).data).toMatchObject({ method: 'cash', branchId: null, day: '2026-12-20' });
  });

  it('asks again for what is missing or can’t be', () => {
    expect(readPay({ amount: '', from: '', day: '', note: 'x'.repeat(121) }, TODAY).problems).toEqual({ amount: 'required', from: 'required', day: 'required', note: 'tooLong' });
    expect(readPay({ ...pay, amount: '0', from: 'cheque', day: '2026-12-27' }, TODAY).problems).toEqual({ amount: 'invalid', from: 'required', day: 'future' });
    expect(readPay({ ...pay, day: '2020-01-01' }, TODAY).problems).toEqual({ day: 'tooOld' });
  });
});
