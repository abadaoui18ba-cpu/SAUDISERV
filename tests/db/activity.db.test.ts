/**
 * The activity log as the owner reads it: newest first, a page at a time, by group, with the
 * names its entries point at as they are now, only the shop's own, and only for the owner.
 */
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ACTIVITY_PAGE } from '@/domain/activity';
import type { Role } from '@/domain/roles';
import { activityLog } from '@/server/activity';
import { withTenant } from '@/server/tenant';
import { PermissionError, type Viewer } from '@/server/viewer';
import { createShop, dropShops, type TestShop } from './helpers';

let shop: TestShop;
let other: TestShop;
let owner: Viewer;

async function viewerAs(s: TestShop, role: Role): Promise<Viewer> {
  const staff = await withTenant(s.tenantId, (tx) => tx.staff.create({ data: { branchId: s.branchId, nameAr: `موظف ${role}`, nameEn: `Staff ${role}`, role } }));
  return {
    userId: randomUUID(),
    sessionId: 'test',
    mobile: '+966500000000',
    email: null,
    tenantId: s.tenantId,
    staffId: staff.id,
    role,
    branchId: s.branchId,
    nameAr: staff.nameAr,
    nameEn: staff.nameEn,
    shopNameAr: 'محل',
    shopNameEn: null,
    isDemo: false,
  };
}

// After the entry createShop() writes, so that one is the oldest.
const base = Date.now() + 60_000;

/** Entries a second apart, oldest first, as the services write them. */
async function log(s: TestShop, entries: { action: string; entity: string; entityId?: string | null; actorId?: string | null; after?: object }[], from = 0) {
  await withTenant(s.tenantId, async (tx) => {
    for (const [i, e] of entries.entries()) {
      await tx.auditLog.create({
        data: { at: new Date(base + (from + i) * 1000), actorId: e.actorId ?? null, action: e.action, entity: e.entity, entityId: e.entityId ?? null, ...(e.after ? { after: e.after } : {}) },
      });
    }
  });
}

beforeAll(async () => {
  [shop, other] = [await createShop('L1'), await createShop('L2')];
  owner = await viewerAs(shop, 'owner');
  // 54 payments, then a price change, an order, a customer's details and an approval through the link.
  await log(
    shop,
    Array.from({ length: 54 }, (_, i) => ({ action: 'payment.created', entity: 'order', entityId: shop.orderId, actorId: owner.staffId, after: { number: 1, kind: 'payment', method: 'cash', amount: (i + 1) * 100 } })),
  );
  await log(
    shop,
    [
      { action: 'price.garment_changed', entity: 'garment_type', entityId: 'thobe', actorId: owner.staffId, after: { price: 30_000, workDays: 5 } },
      { action: 'order.created', entity: 'order', entityId: shop.orderId, actorId: shop.staffId, after: { number: 1, type: 'new', total: 28_000, quantity: 1 } },
      { action: 'customer.updated', entity: 'customer', entityId: shop.customerId, actorId: owner.staffId, after: { changed: ['notes'] } },
      { action: 'design.approved', entity: 'design', entityId: shop.designId, after: { number: 1, version: 1, channel: 'link', total: 28_000, customerId: shop.customerId } },
    ],
    54,
  );
  // The other shop's entry names this shop's customer: it neither shows here nor names anything there.
  await log(other, [{ action: 'customer.exported', entity: 'customer', entityId: shop.customerId }], 100);
});

afterAll(async () => {
  await dropShops([shop.tenantId, other.tenantId]);
});

describe('the activity log', () => {
  it('reads newest first, a page at a time', async () => {
    const first = await activityLog(owner, 'all', null);
    expect(first.entries).toHaveLength(ACTIVITY_PAGE);
    expect(first.entries.slice(0, 4).map((e) => e.action)).toEqual(['design.approved', 'customer.updated', 'order.created', 'price.garment_changed']);
    expect(first.older).toBe(first.entries.at(-1)?.id);
    expect(first.lost).toBe(false);

    const second = await activityLog(owner, 'all', first.older);
    // The rest: the oldest payments, then the shop's first entry from createShop().
    expect(second.entries.map((e) => e.action)).toEqual([...Array<string>(8).fill('payment.created'), 'test.create']);
    expect(second.entries[7]?.after).toMatchObject({ amount: 100 });
    expect(second.older).toBeNull();
    expect(new Set([...first.entries, ...second.entries].map((e) => e.id)).size).toBe(ACTIVITY_PAGE + 9);
  });

  it('keeps a group to its actions; an action no group knows shows under All only', async () => {
    const prices = await activityLog(owner, 'prices', null);
    expect(prices.entries.map((e) => e.action)).toEqual(['price.garment_changed']);
    const money = await activityLog(owner, 'money', null);
    expect(money.entries).toHaveLength(ACTIVITY_PAGE);
    expect(money.entries.every((e) => e.action === 'payment.created')).toBe(true);
    expect((await activityLog(owner, 'money', money.older)).entries).toHaveLength(4);
    expect((await activityLog(owner, 'designs', null)).entries.map((e) => e.action)).toEqual(['design.approved']);
    expect((await activityLog(owner, 'shop', null)).entries).toEqual([]);
  });

  it('names what the entries point at, as it is now, and nothing of another shop', async () => {
    const { names, entries } = await activityLog(owner, 'all', null);
    expect(names.staff[owner.staffId]).toEqual({ nameAr: 'موظف owner', nameEn: 'Staff owner' });
    expect(names.staff[shop.staffId]).toEqual({ nameAr: 'خياط L1', nameEn: null });
    expect(names.customers).toEqual({ [shop.customerId]: 'عميل L1' });
    expect(names.orders).toEqual({ [shop.orderId]: expect.any(Number) });
    expect(names.designs).toEqual({ [shop.designId]: expect.any(Number) });
    expect(entries.some((e) => e.action === 'customer.exported')).toBe(false);

    const theirs = await activityLog(await viewerAs(other, 'owner'), 'all', null);
    expect(theirs.entries.map((e) => e.action)).toEqual(['customer.exported', 'test.create']);
    expect(theirs.names.customers).toEqual({});
  });

  it('keeps no name for a customer who was deleted, whose orders stay with a stand-in', async () => {
    await withTenant(shop.tenantId, (tx) => tx.customer.update({ where: { id: shop.customerId }, data: { deletedAt: new Date() } }));
    try {
      const { names } = await activityLog(owner, 'customers', null);
      expect(names.customers).toEqual({});
    } finally {
      await withTenant(shop.tenantId, (tx) => tx.customer.update({ where: { id: shop.customerId }, data: { deletedAt: null } }));
    }
  });

  it('says a page that starts from an entry the shop doesn’t have is lost', async () => {
    const theirs = await activityLog(await viewerAs(other, 'owner'), 'all', null);
    expect(await activityLog(owner, 'all', theirs.entries[0]?.id ?? '')).toMatchObject({ entries: [], older: null, lost: true });
    expect(await activityLog(owner, 'all', 'not-an-id')).toMatchObject({ entries: [], lost: true });
  });

  it('is the owner’s only', async () => {
    for (const role of ['reception', 'qc', 'tailor', 'driver'] as const) {
      await expect(activityLog(await viewerAs(shop, role), 'all', null)).rejects.toThrow(PermissionError);
    }
  });
});
