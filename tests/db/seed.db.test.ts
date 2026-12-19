import { PrismaPg } from '@prisma/adapter-pg';
import { describe, expect, it } from 'vitest';
import { PrismaClient } from '@/generated/prisma/client';
import { withTenant } from '@/server/tenant';
import { DEMO_TENANT_ID, demoAddOns, demoBranches, demoGarments, demoStaff, demoTemplates, seedDemoShop } from '../../prisma/seed/demo-shop';

describe('demo shop seed', () => {
  it('creates Al Noor Tailoring, marked as a demo, and can run again', async () => {
    const owner = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_OWNER_URL ?? '' }) });
    try {
      await seedDemoShop(owner);
      await seedDemoShop(owner);
    } finally {
      await owner.$disconnect();
    }

    const shop = await withTenant(DEMO_TENANT_ID, async (tx) => ({
      tenant: await tx.tenant.findUniqueOrThrow({ where: { id: DEMO_TENANT_ID } }),
      branches: await tx.branch.count(),
      staff: await tx.staff.findMany({ include: { branch: true } }),
      garments: await tx.garmentType.findMany(),
      addOns: await tx.addOn.count(),
      templates: await tx.messageTemplate.findMany(),
    }));

    expect(shop.tenant).toMatchObject({ nameEn: 'Al Noor Tailoring', nameAr: 'النور للخياطة', isDemo: true });
    expect(shop.branches).toBe(demoBranches.length);
    expect(shop.staff).toHaveLength(demoStaff.length);
    expect(shop.garments).toHaveLength(demoGarments.length);
    expect(shop.addOns).toBe(demoAddOns.length);
    expect(shop.templates).toHaveLength(demoTemplates.length);

    // Workshop roles sit in the workshop; prices are stored in halalas.
    const tailors = shop.staff.filter((s) => s.role === 'tailor');
    expect(tailors).toHaveLength(3);
    for (const t of tailors) expect(t.branch.kind).toBe('workshop');
    expect(shop.garments.find((g) => g.code === 'thobe')?.basePrice).toBe(28_000);
    // Marketing templates start switched off.
    expect(shop.templates.filter((t) => t.purpose === 'marketing').every((t) => !t.enabled)).toBe(true);
  });
});
