import { describe, expect, it } from 'vitest';
import { ACCOUNTS, balanced, isAccount, moneyAccount } from './ledger';

describe('the accounts', () => {
  it('each have a number of their own', () => {
    const codes = Object.values(ACCOUNTS);
    expect(new Set(codes).size).toBe(codes.length);
    expect(codes.every((c) => /^[1-5]\d{3}$/.test(c))).toBe(true);
  });

  it('are known by name, and nothing else is', () => {
    expect(isAccount('cash')).toBe(true);
    for (const x of ['toString', 'Cash', '', null, 4010]) expect(isAccount(x)).toBe(false);
  });

  it('take cash in the cash, and mada and transfers in the bank', () => {
    expect(moneyAccount('cash')).toBe('cash');
    expect([moneyAccount('mada'), moneyAccount('bank_transfer')]).toEqual(['bank', 'bank']);
  });
});

describe('an entry', () => {
  it('keeps the lines that say something', () => {
    expect(balanced([{ account: 'customers', amount: 11_500 }, { account: 'sales', amount: -10_000 }, { account: 'vatOut', amount: -1_500, base: -10_000 }, { account: 'other', amount: 0 }])).toHaveLength(3);
  });

  it('that doesn’t add up to nothing is refused', () => {
    expect(() => balanced([{ account: 'cash', amount: 100 }, { account: 'sales', amount: -99 }])).toThrow('off by 1');
  });
});
