import { PrismaPg } from '@prisma/adapter-pg';
import { describe, expect, it } from 'vitest';
import { normalizeSaudiMobile } from '@/domain/phone';
import { PrismaClient } from '@/generated/prisma/client';
import { withTenant } from '@/server/tenant';
import {
  DEMO_TENANT_ID,
  demoAddOns,
  demoBranches,
  demoCatalog,
  demoCustomerMobile,
  demoCustomers,
  demoDesigns,
  demoGarments,
  demoStaff,
  demoTemplates,
  seedDemoShop,
} from '../../prisma/seed/demo-shop';

// The number `pnpm db:seed` gives the demo owner, so running the tests keeps the demo shop's sign-in working.
const ownerMobile = normalizeSaudiMobile(process.env.DEMO_OWNER_MOBILE ?? '') ?? '+966500000001';

describe('demo shop seed', () => {
  it('creates Al Noor Tailoring, marked as a demo, and can run again', async () => {
    const owner = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_OWNER_URL ?? '' }) });
    let account: { id: string } | null;
    try {
      await seedDemoShop(owner, { ownerMobile });
      await seedDemoShop(owner, { ownerMobile });
      account = await owner.user.findUnique({ where: { mobile: ownerMobile }, select: { id: true } });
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
      customers: await tx.customer.findMany({
        include: {
          profiles: {
            orderBy: { sortOrder: 'asc' },
            include: { measurementSets: { orderBy: { takenAt: 'desc' }, include: { takenBy: { select: { nameEn: true } } } } },
          },
        },
      }),
    }));

    expect(shop.tenant).toMatchObject({ nameEn: 'Al Noor Tailoring', nameAr: 'النور للخياطة', isDemo: true });
    expect(shop.branches).toBe(demoBranches.length);
    expect(shop.staff).toHaveLength(demoStaff.length);
    expect(shop.garments).toHaveLength(demoGarments.length);
    expect(shop.addOns).toBe(demoAddOns.length);
    expect(shop.templates).toHaveLength(demoTemplates.length);

    // The owner's number signs in to the shop; nobody else has one yet.
    const owners = shop.staff.filter((s) => s.role === 'owner');
    expect(owners).toHaveLength(1);
    expect(owners[0]).toMatchObject({ mobile: ownerMobile, userId: account?.id });
    expect(shop.staff.filter((s) => s.mobile !== null)).toHaveLength(1);

    // Workshop roles sit in the workshop; prices are stored in halalas.
    const tailors = shop.staff.filter((s) => s.role === 'tailor');
    expect(tailors).toHaveLength(3);
    for (const t of tailors) expect(t.branch.kind).toBe('workshop');
    expect(shop.garments.find((g) => g.code === 'thobe')?.basePrice).toBe(28_000);
    // Marketing templates start switched off.
    expect(shop.templates.filter((t) => t.purpose === 'marketing').every((t) => !t.enabled)).toBe(true);

    // The prototype's customers, with their measurement history in millimetres.
    expect(shop.customers).toHaveLength(demoCustomers.length);
    const khalid = shop.customers.find((c) => c.mobile === demoCustomerMobile('4821'));
    expect(khalid).toMatchObject({ name: 'خالد الحربي', nameKey: 'خالد الحربي', vip: true, marketingConsent: true, channel: 'whatsapp' });
    expect(khalid?.marketingConsentAt).toBeInstanceOf(Date);
    expect(khalid?.profiles.map((p) => [p.name, p.relation, p.measurementSets.length])).toEqual([
      ['خالد', 'self', 2],
      ['سعود', 'son', 1],
    ]);
    expect(khalid?.profiles[0]?.measurementSets[0]).toMatchObject({ source: 'body', length: 1480, shoulder: 470, takenBy: { nameEn: 'Layla Hassan' } });
    expect(khalid?.profiles[0]?.measurementSets[1]?.shoulder).toBe(465);
    expect(khalid?.profiles[1]?.birthYear).toBe(new Date().getFullYear() - 11);
    // Abu Saleh has no phone: he collects with the printed receipt.
    expect(shop.customers.filter((c) => c.mobile === null)).toMatchObject([{ name: 'أبو صالح', channel: 'receipt', marketingConsent: false }]);
    expect(shop.customers.find((c) => c.isCompany)?.profiles.map((p) => p.relation)).toEqual(['size', 'size']);
  });

  it('has the prototype designs D-201 to D-206, priced from the demo catalog', async () => {
    const studio = await withTenant(DEMO_TENANT_ID, async (tx) => ({
      choices: await tx.catalogChoice.count(),
      designs: await tx.design.findMany({
        orderBy: { number: 'asc' },
        include: {
          customer: { select: { name: true } },
          profile: { select: { name: true } },
          approvals: true,
          links: { orderBy: { createdAt: 'asc' } },
          events: { orderBy: [{ at: 'asc' }, { id: 'asc' }] },
        },
      }),
      counter: await tx.counter.findUnique({ where: { tenantId_name: { tenantId: DEMO_TENANT_ID, name: 'design' } } }),
    }));
    expect(studio.choices).toBe(demoCatalog.length);
    expect(studio.designs.map((d) => [d.number, d.status, d.version])).toEqual(demoDesigns.map((d) => [d.number, d.status, d.version]));
    expect(studio.counter?.value).toBe(206);

    const [d201, d202, d203, , d205, d206] = studio.designs;
    // D-201: thobe 280 + hidden placket 15 + cufflinks 25 + monogram 20, approved on the link (version 2).
    expect(d201?.approvals).toMatchObject([{ version: 2, channel: 'link', total: 34_000, signatureKey: null, imageKey: null }]);
    expect(d201?.events.map((e) => e.kind)).toEqual(['created', 'sent', 'change_requested', 'new_version', 'sent', 'approved_link']);
    expect(d201?.links.map((l) => [l.version, l.revokedAt !== null])).toEqual([
      [1, true],
      [2, false],
    ]);
    expect(d202).toMatchObject({ status: 'sent', customer: { name: 'خالد الحربي' } });
    expect(d202?.links[0]?.expiresAt.getTime()).toBeGreaterThan(Date.now());
    // D-203 is for Saud, Khalid's son.
    expect(d203?.profile.name).toBe('سعود');
    expect(d205).toMatchObject({ status: 'changes', changeNote: 'أريد أن أراه بدون التطريز قبل أن أقرر.' });
    // D-206: thobe 280 + wool 120 + hidden placket 15 + cufflinks 25, approved at the counter.
    expect(d206?.approvals).toMatchObject([{ version: 1, channel: 'counter', total: 44_000 }]);
    expect(d206?.approvals[0]?.snapshot).toMatchObject({ garment: 'thobe', person: { name: 'تركي', child: false }, measurements: { state: 'valid' } });
  });
});
