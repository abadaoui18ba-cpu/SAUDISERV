import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { nextNumber } from '@/server/counters';
import { withTenant } from '@/server/tenant';
import { createShop, dropShops, type TestShop } from './helpers';

let a: TestShop;
let b: TestShop;

beforeAll(async () => {
  a = await createShop('counter-A');
  b = await createShop('counter-B');
});

afterAll(async () => {
  await dropShops([a.tenantId, b.tenantId]);
});

describe('per-shop counters', () => {
  it('count up by one, separately for each shop and each counter', async () => {
    const first = await withTenant(a.tenantId, (tx) => nextNumber(tx, 'credit_note'));
    const second = await withTenant(a.tenantId, (tx) => nextNumber(tx, 'credit_note'));
    const otherShop = await withTenant(b.tenantId, (tx) => nextNumber(tx, 'credit_note'));
    expect([first, second, otherShop]).toEqual([1, 2, 1]);
    // Orders start at A-1001 and invoices at INV-1, which createShop already took in each shop.
    expect(await withTenant(a.tenantId, (tx) => nextNumber(tx, 'order'))).toBe(1002);
    expect(await withTenant(a.tenantId, (tx) => nextNumber(tx, 'invoice'))).toBe(2);
  });

  it('give a number back when the transaction rolls back, so none is skipped', async () => {
    const before = await withTenant(a.tenantId, (tx) => nextNumber(tx, 'credit_note'));
    await expect(
      withTenant(a.tenantId, async (tx) => {
        await nextNumber(tx, 'credit_note');
        throw new Error('payment failed');
      }),
    ).rejects.toThrow('payment failed');
    const after = await withTenant(a.tenantId, (tx) => nextNumber(tx, 'credit_note'));
    expect(after).toBe(before + 1);
  });

  it('never hand out the same number twice under concurrency', async () => {
    const numbers = await Promise.all(
      Array.from({ length: 8 }, () => withTenant(b.tenantId, (tx) => nextNumber(tx, 'order'))),
    );
    expect(new Set(numbers).size).toBe(8);
    expect([...numbers].sort((x, y) => x - y)).toEqual([1002, 1003, 1004, 1005, 1006, 1007, 1008, 1009]);
  });
});
