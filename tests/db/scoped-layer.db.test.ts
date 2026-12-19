/**
 * The scoped layer must hold on its own, not only thanks to row-level security.
 * Here it runs on the owner's connection, which is not restricted by row-level security
 * when the owner is a superuser (as in docker-compose and CI). If the owner is not a
 * superuser, row-level security still applies and the expectations hold all the same.
 */
import { PrismaPg } from '@prisma/adapter-pg';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { PrismaClient } from '@/generated/prisma/client';
import { runScoped, scopeClient, TenantScopeError } from '@/server/tenant';
import { createShop, dropShops, type TestShop } from './helpers';

let a: TestShop;
let b: TestShop;
let owner: PrismaClient;
let scoped: ReturnType<typeof scopeClient>;

beforeAll(async () => {
  a = await createShop('layer-A');
  b = await createShop('layer-B');
  owner = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_OWNER_URL ?? '' }) });
  scoped = scopeClient(owner);
});

afterAll(async () => {
  await owner.$disconnect();
  await dropShops([a.tenantId, b.tenantId]);
});

describe('scoped layer without row-level security', () => {
  it('narrows reads to the current shop', async () => {
    await runScoped(scoped, a.tenantId, async (tx) => {
      expect((await tx.branch.findMany()).every((r) => r.tenantId === a.tenantId)).toBe(true);
      expect(await tx.branch.findUnique({ where: { id: b.branchId } })).toBeNull();
      expect(await tx.staff.findMany({ where: { tenantId: b.tenantId } })).toEqual([]);
      expect(await tx.tenant.findMany({ where: { id: b.tenantId } })).toEqual([]);
      expect(await tx.addOn.count({ where: { OR: [{ id: b.addOnId }, { id: a.addOnId }] } })).toBe(1);
    });
  });

  it('narrows writes to the current shop', async () => {
    const counts = await runScoped(scoped, a.tenantId, async (tx) => ({
      updated: (await tx.garmentType.updateMany({ where: { id: b.garmentId }, data: { basePrice: 1 } })).count,
      deleted: (await tx.messageTemplate.deleteMany({ where: { id: b.templateId } })).count,
    }));
    expect(counts).toEqual({ updated: 0, deleted: 0 });
    await expect(
      runScoped(scoped, a.tenantId, (tx) => tx.staff.update({ where: { id: b.staffId }, data: { nameAr: 'مخترق' } })),
    ).rejects.toThrow();
    await expect(
      runScoped(scoped, a.tenantId, (tx) => tx.branch.create({ data: { tenantId: b.tenantId, nameAr: 'دخيل' } })),
    ).rejects.toThrow(TenantScopeError);
  });

  it('refuses model queries outside a shop context', async () => {
    await expect(scoped.branch.findMany()).rejects.toThrow(TenantScopeError);
  });
});

describe('withTenant() in separately loaded copies of the module', () => {
  // Next.js loads route handlers and pages as separate copies of src/server, while the
  // database client is shared through globalThis: the "inside a shop" marker must be shared too.
  it('works from a second copy once the first made the shared client', async () => {
    vi.resetModules();
    const first = await import('@/server/tenant');
    await first.withTenant(a.tenantId, (tx) => tx.branch.count());
    vi.resetModules();
    const second = await import('@/server/tenant');
    expect(second.withTenant).not.toBe(first.withTenant);
    expect(await second.withTenant(a.tenantId, (tx) => tx.branch.count({ where: { id: a.branchId } }))).toBe(1);
    expect(await second.withTenant(b.tenantId, (tx) => tx.branch.count({ where: { id: a.branchId } }))).toBe(0);
  });
});
