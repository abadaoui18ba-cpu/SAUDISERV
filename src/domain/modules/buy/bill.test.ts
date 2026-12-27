import { describe, expect, it } from 'vitest';
import { readBill, readBillNumber, standingOfBill, type BillInput } from './bill';

const TODAY = '2026-12-26';
const vat = { vat: true, creditDays: 30 };
const none = { vat: false, creditDays: 0 };
const bill = (more: Partial<BillInput> = {}): BillInput => ({ number: 'nw-88417', day: '2026-12-20', dueOn: '', total: '1,661.18', vat: '', note: '', ...more });

describe('a supplier’s invoice as typed', () => {
  it('is due by the supplier’s days, with fifteen percent in it, unless the paper says otherwise', () => {
    expect(readBill('invoice', bill(), vat, TODAY)).toEqual({ problems: {}, data: { number: 'NW-88417', day: '2026-12-20', dueOn: '2027-01-19', total: 166_118, vat: 21_668, note: null } });
    expect(readBill('invoice', bill({ dueOn: '2026-12-31', vat: '216.70', note: '  أول   دفعة ' }), vat, TODAY).data).toMatchObject({ dueOn: '2026-12-31', vat: 21_670, note: 'أول دفعة' });
    // Part of it is without VAT.
    expect(readBill('invoice', bill({ vat: '100' }), vat, TODAY)).toMatchObject({ problems: {}, data: { vat: 10_000 } });
  });

  it('has no VAT, and needs no number, from a supplier that adds none', () => {
    expect(readBill('invoice', bill({ number: '', vat: '20' }), none, TODAY)).toEqual({ problems: {}, data: { number: null, day: '2026-12-20', dueOn: '2026-12-20', total: 166_118, vat: 0, note: null } });
    expect(readBill('invoice', bill({ number: '' }), vat, TODAY).problems).toEqual({ number: 'required' });
  });

  it('is a credit note on its own day; what was owed before Khayt has no number and no VAT', () => {
    expect(readBill('credit', bill({ dueOn: '2027-01-19' }), vat, TODAY).data).toMatchObject({ dueOn: '2026-12-20', vat: 21_668 });
    expect(readBill('opening', bill({ vat: '5' }), vat, TODAY)).toEqual({ problems: {}, data: { number: null, day: '2026-12-20', dueOn: '2027-01-19', total: 166_118, vat: 0, note: null } });
  });

  it('asks again for what can’t be', () => {
    const problems = (more: Partial<BillInput>) => readBill('invoice', bill(more), vat, TODAY).problems;
    expect(problems({ day: '' })).toEqual({ day: 'required' });
    expect(problems({ day: '2026-12-27' })).toEqual({ day: 'future' });
    expect(problems({ day: '2024-12-01' })).toEqual({ day: 'tooOld' });
    expect(problems({ dueOn: '2026-12-19' })).toEqual({ dueOn: 'beforeDay' });
    expect(problems({ dueOn: '2028-12-19' })).toEqual({ dueOn: 'invalid' });
    expect(problems({ total: '' })).toEqual({ total: 'required' });
    expect(problems({ total: '0' })).toEqual({ total: 'invalid' });
    expect(problems({ total: '99999999' })).toEqual({ total: 'invalid' });
    // More than fifteen percent of it: the VAT was typed in the total's place, say.
    expect(problems({ vat: '300' })).toEqual({ vat: 'vatTooMuch' });
    expect(problems({ vat: 'x' })).toEqual({ vat: 'invalid' });
    expect(problems({ number: 'x'.repeat(41), note: 'x'.repeat(201) })).toEqual({ number: 'tooLong', note: 'tooLong' });
  });

  it('is found again however its number was typed', () => {
    expect([readBillNumber(' nw-88417 '), readBillNumber('NW-٨٨٤١٧'), readBillNumber('  ')]).toEqual(['NW-88417', 'NW-88417', null]);
  });

  it('stands as paid, late or due', () => {
    expect(standingOfBill({ dueOn: '2026-12-20', open: 0 }, TODAY)).toEqual({ state: 'paid' });
    expect(standingOfBill({ dueOn: '2026-12-20', open: 1 }, TODAY)).toEqual({ state: 'late', days: 6 });
    expect(standingOfBill({ dueOn: '2026-12-26', open: 1 }, TODAY)).toEqual({ state: 'due', days: 0 });
    expect(standingOfBill({ dueOn: '2026-12-29', open: 1 }, TODAY)).toEqual({ state: 'due', days: 3 });
  });
});
