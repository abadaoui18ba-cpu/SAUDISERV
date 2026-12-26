import { describe, expect, it } from 'vitest';
import { expenseLines, kindsFor, readExpense, settles, type ExpenseInput, type ShopWays } from './expense';

const TODAY = '2026-12-26';
const alone: ShopWays = { vat: true, team: false, buy: false, stock: false, retail: false }, all: ShopWays = { vat: true, team: true, buy: true, stock: true, retail: true };
const typed: ExpenseInput = { what: '  إيجار   المعرض ', kind: 'rent', amount: '11,500', invoice: true, from: 'bank_transfer', day: '2026-12-01', branch: 'b1', monthly: true };
const read = (over: Partial<ExpenseInput> = {}, shop: ShopWays = alone) => readExpense({ ...typed, ...over }, { ...shop, branches: ['b1', 'b2'] }, TODAY);

describe('the kinds of expense', () => {
  it('leave out what another section brings by itself, and the VAT of a shop that has none', () => {
    expect(kindsFor(alone)).toEqual(['rent', 'power', 'gov', 'fix', 'ads', 'fees', 'cloth', 'supplies', 'pay', 'insurance', 'vat', 'other']);
    expect(kindsFor(all)).toEqual(['rent', 'power', 'gov', 'fix', 'ads', 'fees', 'insurance', 'vat', 'other']);
    expect(kindsFor({ ...all, vat: false })).not.toContain('vat');
    // Products to sell are bought by those that sell some, unless their supplier's invoice comes from Purchasing.
    expect([kindsFor({ ...alone, retail: true }).includes('goods'), kindsFor({ ...alone, retail: true, buy: true }).includes('goods')]).toEqual([true, false]);
  });

  it('that pay what is owed already are no cost', () => {
    expect([settles('vat', alone), settles('insurance', all)]).toEqual([true, true]);
    expect([settles('insurance', alone), settles('rent', all)]).toEqual([false, false]);
  });
});

describe('an expense as typed', () => {
  it('is read, with the VAT inside it', () => {
    expect(read()).toEqual({ problems: {}, data: { what: 'إيجار المعرض', kind: 'rent', amount: 1_150_000, vat: 150_000, method: 'bank_transfer', drawerId: null, branchId: 'b1', day: '2026-12-01', quarter: null, monthly: true } });
  });

  it('has VAT only with a tax invoice, in a registered shop, on what carries it', () => {
    expect(read({ invoice: false }).data.vat).toBe(0);
    expect(read({}, { ...alone, vat: false }).data.vat).toBe(0);
    for (const kind of ['gov', 'pay', 'insurance', 'vat']) expect(read({ kind }).data.vat).toBe(0);
  });

  it('says which quarter it pays, when it is VAT paid to the authority: one that is over', () => {
    expect(read({ kind: 'vat', quarter: '2026-3' })).toMatchObject({ problems: {}, data: { quarter: '2026-3', vat: 0 } });
    // The one that runs, one too long ago, and what isn't one.
    for (const quarter of [undefined, '', '2026-4', '2027-1', '2024-3', 'x']) expect(read({ kind: 'vat', quarter }).problems).toEqual({ quarter: 'required' });
    expect(read({ kind: 'vat', quarter: '2024-4' }).problems).toEqual({});
    expect(read({ kind: 'rent', quarter: '2026-3' })).toMatchObject({ problems: {}, data: { quarter: null } });
  });

  it('from a drawer is today’s, whatever day was typed', () => {
    expect(read({ from: 'drawer:b2', day: '2026-11-01' }).data).toMatchObject({ method: 'cash', drawerId: 'b2', day: TODAY });
  });

  it('takes Arabic digits', () => {
    expect(read({ amount: '٥٧٥' }).data).toMatchObject({ amount: 57_500, vat: 7_500 });
  });

  it('says what is wrong, field by field', () => {
    expect(read({ what: ' ', kind: '', amount: '', branch: 'x', day: '2026-12-27' }).problems).toEqual({ what: 'required', kind: 'required', amount: 'required', branch: 'gone', day: 'future' });
    expect(read({ what: 'x'.repeat(81), amount: 'ten', from: '' }).problems).toMatchObject({ what: 'tooLong', amount: 'invalid', from: 'required' });
    // Wages come from People, and cloth from Purchasing: typed here they would count twice.
    expect(read({ kind: 'pay' }, all).problems.kind).toBe('required');
    expect(read({ kind: 'cloth' }, all).problems.kind).toBe('required');
  });
});

describe('what an expense means in the accounts', () => {
  const lines = (over: Partial<ExpenseInput>, shop: ShopWays = alone) => expenseLines(read(over, shop).data, shop).filter((l) => l.amount !== 0);

  it('is its cost, the VAT to claim, and the money that left', () => {
    expect(lines({})).toEqual([{ account: 'rent', amount: 1_000_000, branchId: 'b1' }, { account: 'vatIn', amount: 150_000, base: 1_000_000 }, { account: 'bank', amount: -1_150_000, branchId: null }]);
    expect(lines({ from: 'drawer:b2', invoice: false })[1]).toEqual({ account: 'cash', amount: -1_150_000, branchId: 'b2' });
  });

  it('is what was owed when it pays the tax, or the insurance that the wages said', () => {
    expect(lines({ kind: 'vat' })[0]?.account).toBe('vatPaid');
    expect(lines({ kind: 'insurance' }, all)[0]?.account).toBe('insuranceDue');
    expect(lines({ kind: 'insurance' })[0]?.account).toBe('insurance');
  });

  it('is in the stock when it bought cloth that the stock counts', () => {
    expect(lines({ kind: 'cloth' }, { ...alone, stock: true })[0]?.account).toBe('stock');
    expect(lines({ kind: 'cloth' })[0]?.account).toBe('cloth');
    expect(lines({ kind: 'supplies' }, { ...alone, stock: true })[0]?.account).toBe('cloth');
  });

  it('waits in the stock when it bought products to sell: they cost the day they are sold', () => {
    expect(lines({ kind: 'goods' }, { ...alone, retail: true })).toEqual([{ account: 'stock', amount: 1_000_000, branchId: 'b1' }, { account: 'vatIn', amount: 150_000, base: 1_000_000 }, { account: 'bank', amount: -1_150_000, branchId: null }]);
  });

  it('always adds up to nothing', () => {
    const shop = { ...alone, retail: true };
    for (const amount of ['0.01', '1', '333.33', '99,999.99']) for (const kind of kindsFor(shop)) expect(lines({ amount, kind }, shop).reduce((s, l) => s + l.amount, 0)).toBe(0);
  });
});
