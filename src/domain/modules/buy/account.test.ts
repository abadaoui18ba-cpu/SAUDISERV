import { describe, expect, it } from 'vitest';
import { accountOf, checkPay, dueOf, purchasesVat, statementOf, type AccountBill, type AccountPayment } from './account';

let n = 0;
const at = () => new Date(Date.UTC(2026, 11, 1) + (n += 1) * 60_000);
const bill = (id: string, total: number, dueOn: string, more: Partial<AccountBill> = {}): AccountBill => ({ id, kind: 'invoice', day: '2026-12-01', dueOn, total, creditsId: null, at: at(), ...more });
const credit = (id: string, total: number, creditsId: string | null = null): AccountBill => bill(id, total, '2026-12-05', { kind: 'credit', creditsId, day: '2026-12-05' });
const paid = (id: string, amount: number, billId: string | null = null, on = '2026-12-06'): AccountPayment => ({ id, billId, amount, on, at: at() });
const left = (bills: AccountBill[], payments: AccountPayment[]) => { const a = accountOf(bills, payments); return { ...Object.fromEntries(a.open), owed: a.owed, ahead: a.ahead }; };

describe('what the shop owes a supplier', () => {
  const a = bill('a', 1_000, '2026-12-10');
  const b = bill('b', 500, '2026-12-20');
  const old = bill('old', 300, '2026-11-01', { kind: 'opening', day: '2026-11-01' });

  it('is its invoices, less what each was paid', () => {
    expect(left([a, b], [])).toEqual({ a: 1_000, b: 500, owed: 1_500, ahead: 0 });
    expect(left([a, b], [paid('1', 500, 'b')])).toEqual({ a: 1_000, b: 0, owed: 1_000, ahead: 0 });
    expect(left([], [])).toEqual({ owed: 0, ahead: 0 });
  });

  it('goes to the invoice that falls due first when nothing says for which', () => {
    expect(left([b, a, old], [paid('1', 900)])).toEqual({ old: 0, a: 400, b: 500, owed: 900, ahead: 0 });
    // What one was paid too much is for the next.
    expect(left([a, b], [paid('1', 700, 'b')])).toEqual({ a: 800, b: 0, owed: 800, ahead: 0 });
  });

  it('keeps what was paid ahead for the next invoice', () => {
    expect(left([a], [paid('1', 1_200)])).toEqual({ a: 0, owed: 0, ahead: 200 });
    expect(left([a, b], [paid('1', 1_200)])).toEqual({ a: 0, b: 300, owed: 300, ahead: 0 });
  });

  it('takes a credit note off its invoice, or off what falls due first', () => {
    expect(left([a, b, credit('c', 200, 'b')], [])).toEqual({ a: 1_000, b: 300, owed: 1_300, ahead: 0 });
    expect(left([a, b, credit('c', 200)], [])).toEqual({ a: 800, b: 500, owed: 1_300, ahead: 0 });
    // For an invoice that was paid already: what is left of it is the shop's.
    expect(left([b, credit('c', 200, 'b')], [paid('1', 500, 'b')])).toEqual({ b: 0, owed: 0, ahead: 200 });
  });

  it('follows a payment that was taken back, and money the supplier gave back', () => {
    expect(left([a, b], [paid('1', 500, 'b'), paid('2', -500, 'b')])).toEqual({ a: 1_000, b: 500, owed: 1_500, ahead: 0 });
    expect(left([b, credit('c', 200, 'b')], [paid('1', 500, 'b'), paid('2', -200)])).toEqual({ b: 0, owed: 0, ahead: 0 });
    // Given back without a credit note: the invoice stands.
    expect(left([a, b], [paid('1', 1_500), paid('2', -200)])).toEqual({ a: 0, b: 200, owed: 200, ahead: 0 });
    expect(left([], [paid('1', -200)])).toEqual({ owed: 200, ahead: 0 });
  });

  it('gives what was paid for an invoice taken out to the others', () => {
    expect(left([a], [paid('1', 500, 'gone')])).toEqual({ a: 500, owed: 500, ahead: 0 });
  });

  it('is late by its day, not by its age', () => {
    expect(dueOf([{ dueOn: '2026-12-10', open: 1_000 }, { dueOn: '2026-12-20', open: 500 }, { dueOn: '2026-11-01', open: 300 }], '2026-12-15')).toEqual({ notYet: 500, late: 1_000, veryLate: 300 });
    expect(dueOf([{ dueOn: '2026-12-15', open: 1_000 }], '2026-12-15')).toEqual({ notYet: 1_000, late: 0, veryLate: 0 });
  });

  it('is told line by line, with what was owed after each', () => {
    const rows = statementOf([b, a, credit('c', 200)], [paid('1', 1_000, null, '2026-12-06'), paid('2', 700, null, '2026-12-07'), paid('3', -400, null, '2026-12-08')]);
    expect(rows.map((r) => [r.kind, r.amount, r.balance])).toEqual([['invoice', 1_000, 1_000], ['invoice', 500, 1_500], ['credit', -200, 1_300], ['paid', -1_000, 300], ['paid', -700, -400], ['gaveBack', 400, 0]]);
  });
});

it('pays more than is owed only when it is said to be ahead', () => {
  expect([checkPay(null, 100, false), checkPay(0, 100, false), checkPay(1.5, 100, false), checkPay(101, 100, false), checkPay(101, 100, true), checkPay(100, 100, false)]).toEqual(['amount', 'amount', 'amount', 'tooMuch', 'ok', 'ok']);
});

it('adds up the VAT paid to suppliers, without what had none and what was owed before', () => {
  expect(purchasesVat([
    { kind: 'invoice', total: 11_500, vat: 1_500 },
    { kind: 'credit', total: 2_300, vat: 300 },
    { kind: 'invoice', total: 5_000, vat: 0 },
    { kind: 'opening', total: 9_000, vat: 0 },
  ])).toEqual({ net: 8_000, vat: 1_200 });
});
