import { PrismaPg } from '@prisma/adapter-pg';
import { describe, expect, it } from 'vitest';
import { monthAfter, monthOf, riyadhDay } from '@/domain/calendar';
import { normalizeSaudiIban } from '@/domain/iban';
import { readZatcaQr } from '@/domain/invoice';
import { COUNTER_GARMENT } from '@/domain/order';
import { normalizeSaudiMobile } from '@/domain/phone';
import { nameKey } from '@/domain/search';
import { PrismaClient } from '@/generated/prisma/client';
import { boxesView } from '@/server/modules/books/boxes';
import { expensesView } from '@/server/modules/books/expenses';
import { filesView } from '@/server/modules/books/files';
import { monthView } from '@/server/modules/books/month';
import { ordersView } from '@/server/modules/books/orders';
import { owedView } from '@/server/modules/books/owed';
import { billList } from '@/server/modules/buy/bills';
import { needList } from '@/server/modules/buy/need';
import { orderList } from '@/server/modules/buy/orders';
import { recordPage } from '@/server/modules/buy/record';
import { campaignsView } from '@/server/modules/reach/campaigns';
import { familyView } from '@/server/modules/reach/occasions';
import { offersView } from '@/server/modules/reach/offers';
import { groupsView, groupView } from '@/server/modules/reach/people';
import { seasonView } from '@/server/modules/reach/season';
import { workOut } from '@/server/modules/retail/costs';
import { earnedView } from '@/server/modules/retail/earned';
import { itemsView } from '@/server/modules/retail/items';
import { itemView } from '@/server/modules/retail/one';
import { salesView } from '@/server/modules/retail/sales';
import { clothList, clothPage, rollPage } from '@/server/modules/stock/cloths';
import { cuttingDesk } from '@/server/modules/stock/desk';
import { orderClothPage, ownCloths } from '@/server/modules/stock/order-cloth';
import { supplyList } from '@/server/modules/stock/supplies';
import { advancesBoard } from '@/server/modules/team/advances';
import { peopleList, personPage } from '@/server/modules/team/files';
import { leaveBoard } from '@/server/modules/team/leave';
import { payMonth } from '@/server/modules/team/pay';
import type { Viewer } from '@/server/permissions';
import { withTenant } from '@/server/tenant';
import {
  DEMO_CR_NUMBER,
  DEMO_TENANT_ID,
  DEMO_VAT_NUMBER,
  demoAddOns,
  demoBranches,
  demoCatalog,
  demoCustomerMobile,
  demoCustomers,
  demoDesigns,
  demoGarments,
  demoCompanyOrders,
  demoOrders,
  demoPickupCode,
  demoStaff,
  demoTemplates,
  seedDemoShop,
} from '../../prisma/seed/demo-shop';
import { demoMonthly } from '../../prisma/seed/demo-books';
import { demoPurchases, demoPurchaseTotal, demoSuppliers } from '../../prisma/seed/demo-buy';
import { demoSeasonCustomers } from '../../prisma/seed/demo-reach';
import { demoGoods, demoSales, goodKey } from '../../prisma/seed/demo-retail';
import { demoCloths, demoCuts, demoOwnCloth, demoSupplies } from '../../prisma/seed/demo-stock';
import { demoAdvance, demoPeople } from '../../prisma/seed/demo-team';

/** The thobes of last Eid, whose customers the marketing brings back: D-101 to D-111, and A-951 to A-961 made from them. */
const SEASON_DESIGNS = Array.from({ length: 11 }, (_, n) => 101 + n), SEASON_ORDERS = SEASON_DESIGNS.map((n) => n + 850);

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

    expect(shop.tenant).toMatchObject({ nameEn: 'Al Noor Tailoring', nameAr: 'النور للخياطة', isDemo: true, vatNumber: DEMO_VAT_NUMBER, crNumber: DEMO_CR_NUMBER });
    expect(shop.branches).toBe(demoBranches.length);
    expect(shop.staff).toHaveLength(demoStaff.length);
    // What the counter sells is of a kind of its own, which nobody takes measurements for.
    expect(shop.garments.filter((g) => g.code !== COUNTER_GARMENT)).toHaveLength(demoGarments.length);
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
    const customers = shop.customers.filter((c) => !c.walkIn);
    expect(customers).toHaveLength(demoCustomers.length + demoSeasonCustomers.length);
    const khalid = shop.customers.find((c) => c.mobile === demoCustomerMobile('4821'));
    expect(khalid).toMatchObject({ name: 'خالد الحربي', nameKey: nameKey('خالد الحربي'), vip: true, marketingConsent: true, channel: 'whatsapp' });
    expect(khalid?.marketingConsentAt).toBeInstanceOf(Date);
    expect(khalid?.profiles.map((p) => [p.name, p.relation, p.measurementSets.length])).toEqual([
      ['خالد', 'self', 2],
      ['سعود', 'son', 1],
    ]);
    expect(khalid?.profiles[0]?.measurementSets[0]).toMatchObject({ source: 'body', length: 1480, shoulder: 470, takenBy: { nameEn: 'Layla Hassan' } });
    expect(khalid?.profiles[0]?.measurementSets[1]?.shoulder).toBe(465);
    expect(khalid?.profiles[1]?.birthYear).toBe(new Date().getFullYear() - 11);
    // Abu Saleh has no phone: he collects with the printed receipt.
    expect(customers.filter((c) => c.mobile === null)).toMatchObject([{ name: 'أبو صالح', channel: 'receipt', marketingConsent: false }]);
    expect(shop.customers.find((c) => c.isCompany)?.profiles.map((p) => p.relation)).toEqual(['size', 'size']);
  });

  it('has the prototype designs D-201 to D-206 and those of its thobe orders, priced from the demo catalog', async () => {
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
    // Last Eid's thobes first, whose customers the marketing brings back.
    const season = studio.designs.filter((d) => d.number < 201), designs = studio.designs.filter((d) => d.number >= 201);
    expect(season.map((d) => [d.number, d.status])).toEqual(SEASON_DESIGNS.map((n) => [n, 'approved']));
    expect(designs.map((d) => [d.number, d.status, d.version])).toEqual(demoDesigns.map((d) => [d.number, d.status, d.version]));
    expect(studio.counter?.value).toBe(214);

    const [d201, d202, d203, , d205, d206] = designs;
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

describe('demo orders', () => {
  it('are the prototype orders, priced and paid as the counter would have taken them', async () => {
    const orders = await withTenant(DEMO_TENANT_ID, async (tx) => ({
      rows: await tx.order.findMany({
        orderBy: { number: 'asc' },
        include: { items: { include: { design: { select: { number: true } } } }, payments: true, fittings: true, reworkOf: { select: { number: true } }, events: true },
      }),
      counter: await tx.counter.findUnique({ where: { tenantId_name: { tenantId: DEMO_TENANT_ID, name: 'order' } } }),
    }));
    const numbers = [...SEASON_ORDERS, ...[...demoOrders, ...demoCompanyOrders(riyadhDay(new Date())), ...demoSales].map((o) => o.number)];
    expect(orders.rows.map((o) => o.number)).toEqual(numbers.sort((a, b) => a - b));
    // The sales at the counter follow its orders: the next number is A-1081.
    expect(orders.counter?.value).toBe(1080);
    const by = (n: number) => orders.rows.find((o) => o.number === n);

    // A-1042: two of D-201 (340 SAR), rush +30%: 442 each, half paid in cash.
    expect(by(1042)).toMatchObject({ type: 'new', rush: true, stage: 'sew', total: 88_400, pickupCode: demoPickupCode(1042) });
    expect(by(1042)?.items).toMatchObject([{ quantity: 2, unitPrice: 44_200, needsEmbroidery: true, designVersion: 2, design: { number: 201 } }]);
    expect(by(1042)?.payments).toMatchObject([{ kind: 'deposit', method: 'cash', amount: 44_200 }]);
    // Bulk uniforms, delivered by the driver, nothing paid yet.
    expect(by(1044)).toMatchObject({ type: 'bulk', delivery: true, total: 560_000, payments: [] });
    // A-1047 remakes the alteration A-1040 at no charge.
    expect(by(1047)).toMatchObject({ type: 'rework', total: 0, reworkOf: { number: 1040 }, payments: [] });
    expect(by(1046)).toMatchObject({ type: 'alteration', items: [{ note: 'تقصير ثوبين 3 سم من الأسفل.' }] });
    // Every thobe is made from an approved design; other garments are ordered directly.
    for (const o of orders.rows) {
      const kind = (o.items[0]?.snapshot as { kind?: string; garment?: { kind?: string } }).garment?.kind;
      expect(o.items[0]?.designId !== null).toBe(kind === 'thobe' || kind === 'kid_thobe');
    }
    expect(orders.rows.filter((o) => o.fittings.length).map((o) => o.number)).toEqual([1036, 1038, 1043, 1045]);
    expect(by(1036)?.events.filter((e) => e.kind !== 'stage_done').map((e) => e.kind).sort()).toEqual(['created_from_design', 'deposit', 'fitting_booked', 'invoiced']);
  });

  it('have their tax invoices, issued and numbered as the orders were taken', async () => {
    const shop = await withTenant(DEMO_TENANT_ID, async (tx) => ({
      invoices: await tx.invoice.findMany({ orderBy: { number: 'asc' }, include: { order: { select: { number: true, total: true, createdAt: true, branchId: true } } } }),
      orders: await tx.order.findMany({ orderBy: { number: 'asc' }, select: { number: true, total: true } }),
      counter: await tx.counter.findUnique({ where: { tenantId_name: { tenantId: DEMO_TENANT_ID, name: 'invoice' } } }),
    }));
    // Every order that charges something has its invoice; the free rework A-1047 has none.
    expect(shop.invoices.map((i) => i.order.number).sort((a, b) => a - b)).toEqual(shop.orders.filter((o) => o.total > 0).map((o) => o.number));
    expect(shop.invoices.map((i) => i.number)).toEqual(shop.invoices.map((_, n) => n + 1));
    expect(shop.counter?.value).toBe(shop.invoices.length);
    for (const [n, i] of shop.invoices.entries()) {
      expect(i).toMatchObject({ type: 'invoice', total: i.order.total, issuedAt: i.order.createdAt, branchId: i.order.branchId, invoiceId: null });
      expect(i.net + i.vat).toBe(i.total);
      expect(i.issuedAt.getTime()).toBeGreaterThanOrEqual(shop.invoices[n - 1]?.issuedAt.getTime() ?? 0);
      const qr = readZatcaQr(i.qr);
      expect([qr?.get(1), qr?.get(2)]).toEqual(['النور للخياطة', DEMO_VAT_NUMBER]);
    }
    // The school's orders get tax invoices with its name and address; everyone else a simplified one.
    const companies = demoCompanyOrders(riyadhDay(new Date())).map((o) => o.number), standard = shop.invoices.filter((i) => i.kind === 'standard');
    expect(standard.filter((i) => !companies.includes(i.order.number)).map((i) => [i.order.number, i.buyer])).toEqual([
      [1044, { name: 'مدارس الروابي', vatNumber: null, address: 'حي الملقا، الرياض', poNumber: null, national: null }],
      [1048, { name: 'مدارس الروابي', vatNumber: null, address: 'حي الملقا، الرياض', poNumber: null, national: null }],
    ]);
    expect(standard).toHaveLength(companies.length + 2);
    expect(shop.invoices.filter((i) => i.kind === 'simplified').every((i) => i.buyer === null)).toBe(true);
  });

  it('are worked by the prototype’s workers, each stage finished before now', async () => {
    const shop = await withTenant(DEMO_TENANT_ID, async (tx) => ({
      staff: await tx.staff.findMany({ select: { id: true, nameEn: true, role: true, pinHash: true } }),
      orders: await tx.order.findMany({
        orderBy: { number: 'asc' },
        include: { items: true, events: { where: { kind: 'stage_done' }, orderBy: [{ at: 'asc' }, { id: 'asc' }] } },
      }),
    }));
    const name = (id: string | null | undefined) => shop.staff.find((s) => s.id === id)?.nameEn ?? null;
    const by = (n: number) => shop.orders.find((o) => o.number === n);

    // A-1042 (D-201, with a monogram): Rafiq sews it; cutting, embroidery, finishing and the check are the prototype's.
    const a1042 = by(1042)?.items[0];
    expect([a1042?.cutterId, a1042?.tailorId, a1042?.embroidererId, a1042?.finisherId, a1042?.inspectorId].map(name)).toEqual([
      'Imran Khan',
      'Rafiq Ahmed',
      'Farid Aziz',
      'Bilal Raza',
      'Mansour Al-Qarni',
    ]);
    // Order taken, then cut: the supervisor sent it to cutting and Imran finished it.
    expect(by(1042)?.events.map((e) => [e.stage, name(e.workerId), name(e.staffId)])).toEqual([
      ['new', null, 'Mansour Al-Qarni'],
      ['cut', 'Imran Khan', 'Imran Khan'],
    ]);
    // Nobody sews A-1045 yet; nothing to embroider on the uniforms.
    expect(by(1045)?.items[0]?.tailorId).toBeNull();
    expect(by(1044)?.items[0]?.embroidererId).toBeNull();
    // A delivered piece went through every stage up to the check; no history ends in the future.
    expect(by(1027)?.events.at(-1)?.stage).toBe('qc');
    const now = Date.now();
    for (const o of shop.orders) {
      for (const e of o.events) expect(e.at.getTime()).toBeLessThanOrEqual(now);
      expect(o.events.every((e, i, all) => i === 0 || e.at >= (all[i - 1]?.at ?? e.at))).toBe(true);
    }
    // Workshop workers have the demo PIN; nobody else has one.
    expect(shop.staff.filter((s) => s.pinHash).map((s) => s.role).sort()).toEqual(['cutter', 'embroiderer', 'finisher', 'qc', 'tailor', 'tailor', 'tailor']);
  });
});

async function demoOwner(): Promise<Viewer> {
  const staff = await withTenant(DEMO_TENANT_ID, (tx) => tx.staff.findFirstOrThrow({ where: { role: 'owner' }, include: { tenant: true } }));
  return {
    userId: staff.userId ?? '', sessionId: 'test', mobile: null, email: null, tenantId: DEMO_TENANT_ID, staffId: staff.id, role: 'owner', branchId: staff.branchId,
    nameAr: staff.nameAr, nameEn: staff.nameEn, shopNameAr: staff.tenant.nameAr, shopNameEn: staff.tenant.nameEn, isDemo: true,
  };
}

describe('demo stock', () => {
  it('holds the orders that wait to be cut, and leaves nothing for anybody to say', async () => {
    const owner = await demoOwner();
    const list = await clothList(owner);
    expect(list).toMatchObject({ rolls: demoCloths.flatMap((c) => c.rolls).length, waiting: 3, short: [] });
    expect(list.cloths.map((c) => c.nameEn).sort()).toEqual(demoCloths.map((c) => c.nameEn).sort());
    // The rolls are numbered as they came, and the next one follows them.
    const numbers = (await Promise.all(list.cloths.map((c) => clothPage(owner, c.id)))).flatMap((c) => c?.rollRows.map((r) => r.number) ?? []);
    expect(numbers.sort((a, b) => a - b)).toEqual(Array.from({ length: list.rolls }, (_, i) => i + 1));
    const counter = await withTenant(DEMO_TENANT_ID, (tx) => tx.counter.findUnique({ where: { tenantId_name: { tenantId: DEMO_TENANT_ID, name: 'roll' } } }));
    expect(counter?.value).toBe(list.rolls);

    const desk = await cuttingDesk(owner);
    expect(desk.waiting.map((w) => w.number).sort()).toEqual([1031, 1043, 1045]);
    expect(desk).toMatchObject({ ask: [], unsaid: [], unmeasured: 0 });
    // What was cut is what the shop's own figures say such an order takes.
    for (const cut of demoCuts) {
      const piece = (await orderClothPage(owner, cut.order))?.pieces[0];
      expect([cut.order, cut.metres]).toEqual([cut.order, ((piece?.pieceCm ?? 0) * (piece?.quantity ?? 0)) / 100]);
    }
    expect((await ownCloths(owner)).map((o) => [o.number, o.what, o.cm / 100]).sort()).toEqual(demoOwnCloth.map((o) => [o.order, o.what, o.metres]));
    const supplies = await supplyList(owner);
    expect(supplies.map((x) => [x.nameEn, x.leftQty / 1000]).sort()).toEqual(demoSupplies.map((x) => [x.nameEn, x.left]).sort());
    expect(supplies.filter((x) => x.state === 'low').map((x) => x.nameEn)).toEqual(['Collar interlining']);
  });
});

describe('demo purchasing', () => {
  it('has orders on their way, invoices to pay and something to order, and agrees with the stock', async () => {
    const owner = await demoOwner();
    const paid = (p: (typeof demoPurchases)[number]) => (p.bill?.paid?.amount === 'all' ? demoPurchaseTotal(p) : (p.bill?.paid?.amount ?? 0));
    const orders = await orderList(owner, null);
    const coming = demoPurchases.filter((p) => p.came === undefined);
    expect(orders.open.map((o) => o.number).sort()).toEqual(coming.map((p) => p.number).sort());
    expect(orders.past).toHaveLength(demoPurchases.length - coming.length);
    const owed = demoPurchases.reduce((sum, p) => sum + (p.bill ? demoPurchaseTotal(p) - paid(p) : 0), 0);
    expect(orders.money).toMatchObject({ coming: coming.reduce((sum, p) => sum + demoPurchaseTotal(p), 0), owed });
    expect(await billList(owner, null)).toMatchObject({ owed, unbilled: [] });
    expect((await billList(owner, null)).open.map((b) => b.number).sort()).toEqual(demoPurchases.flatMap((p) => (p.bill && paid(p) < demoPurchaseTotal(p) ? [p.bill.number] : [])).sort());

    // The rolls of the stock that came with an order say so, and their lengths are what was received.
    const cloths = (await clothList(owner)).cloths;
    const rolls = (await Promise.all(cloths.map((c) => clothPage(owner, c.id)))).flatMap((c) => c?.rollRows.map((r) => r.number) ?? []);
    const from = (await Promise.all(rolls.map((r) => rollPage(owner, r)))).flatMap((r) => (r?.came ? [r.came.number] : []));
    expect([...new Set(from)].sort()).toEqual(demoPurchases.filter((p) => p.lines.some((l) => l.lot)).map((p) => p.number).sort());
    // What is on its way is said beside the cloth, and what is under its minimum is to be ordered.
    expect(cloths.flatMap((c) => c.coming.map((x) => x.number)).sort()).toEqual(coming.filter((p) => p.lines.some((l) => l.kind === 'cloth')).map((p) => p.number).sort());
    expect((await needList(owner))?.map((g) => [g.supplier?.nameEn, g.rows.map((r) => r.nameEn)])).toEqual([[demoSuppliers[2].nameEn, ['Collar interlining']]]);
    const verdicts = (await recordPage(owner)).suppliers.map((s) => [s.nameEn, s.record.verdict]);
    expect(Object.fromEntries(verdicts)).toEqual({ [demoSuppliers[0].nameEn]: 'good', [demoSuppliers[1].nameEn]: 'unknown', [demoSuppliers[2].nameEn]: 'unknown', [demoSuppliers[3].nameEn]: 'unknown' });
  });
});

describe('demo products', () => {
  it('leave on the shelves what was counted, sold and brought, and cost what their page says', async () => {
    const owner = await demoOwner(), { items, counts } = await itemsView(owner, { show: 'all', branchId: null });
    expect(items.map((i) => i.nameEn).sort()).toEqual(demoGoods.map((g) => g.nameEn).sort());
    // One is the shop's own, which Khayt's list doesn't have.
    expect(items.filter((i) => i.ready === null).map((i) => [i.group, i.nameEn])).toEqual([['other', 'Clothes spray']]);
    // Some to buy more of, and one to count: more of it was sold than anybody had counted.
    expect(counts).toMatchObject({ low: 3, under: 1, unknown: 0, gone: 0 });
    expect(items.filter((i) => i.sizes.some((s) => s.state === 'under')).map((i) => i.nameEn)).toEqual(['Taqiyah cap']);

    for (const good of demoGoods) {
      const page = await itemView(owner, items.find((i) => i.nameEn === good.nameEn)?.id ?? ''), whole = good.unit === 'metre' ? 100 : 1;
      const said = demoBranches.filter((b) => b.kind === 'showroom').flatMap(({ key: branch, nameEn }) =>
        good.sizes.map((s) => {
          const name = goodKey(good.key, s.label), counted = branch === 'olaya' ? s.olaya : s.malqa;
          const sold = demoSales.filter((x) => x.branch === branch).flatMap((x) => x.lines).reduce((sum, [key, label, count]) => (goodKey(key, label) === name ? sum + count : sum), 0);
          const came = demoPurchases.filter((p) => p.branch === branch && p.came !== undefined).flatMap((p) => p.lines).reduce((sum, l) => (l.name === name ? sum + l.count : sum), 0);
          return [nameEn, s.label, counted === null ? null : Math.round((counted - sold + came) * whole)];
        }),
      );
      const shelves = said.map(([branch, label]) => {
        const shelf = page?.sizes.find((s) => s.label === label)?.shelves.find((x) => page.branches.find((b) => b.id === x.branchId)?.nameEn === branch);
        return [branch, label, shelf?.known ? shelf.has : null];
      });
      expect([good.nameEn, shelves]).toEqual([good.nameEn, said]);
      expect([good.nameEn, page?.cost?.each === null]).toEqual([good.nameEn, good.cost === null]);
    }

    // What the seed wrote of what they cost is what the app works out itself.
    const costs = () => withTenant(DEMO_TENANT_ID, (tx) => tx.retailCost.findMany({ orderBy: { id: 'asc' }, select: { id: true, cost: true } })), written = await costs();
    await withTenant(DEMO_TENANT_ID, async (tx) => {
      for (const i of items) await workOut(tx, i.id);
    });
    expect(await costs()).toEqual(written);
  });

  it('were sold at both counters, and earned what the accounts count too', async () => {
    const owner = await demoOwner(), today = riyadhDay(new Date()), sales = await salesView(owner, { branchId: null, typed: '', before: null });
    expect(sales.rows.map((s) => s.number)).toEqual(demoSales.map((s) => s.number).reverse());
    const soldToday = sales.rows.filter((s) => riyadhDay(s.at) === today);
    expect(sales.sold).toEqual({ count: soldToday.length, back: 0, total: soldToday.reduce((sum, s) => sum + s.total, 0) });
    expect(sales.rows.filter((s) => !s.walkIn).map((s) => [s.customer, s.withOrder])).toEqual([['عبدالله الزهراني', null], ['خالد الحربي', 1027]]);

    for (const month of [monthOf(today), monthAfter(monthOf(today), -1)]) {
      const earned = await earnedView(owner, { month, branchId: null }), books = await monthView(owner, month);
      expect([month, earned.sales, earned.cost, earned.unpriced]).toEqual([month, books.goodsSales, books.figures.goods, books.unpricedGoods]);
      expect([month, earned.earned > 0]).toEqual([month, earned.rows.length > 0]);
    }
  });
});

describe('demo people', () => {
  it('has a file for each person, who came in, requests to answer and last month’s pay, which adds up', async () => {
    const owner = await demoOwner();
    const { people } = await peopleList(owner);
    expect(people.map((p) => p.nameEn).sort()).toEqual(demoStaff.filter((s) => s.role !== 'owner').map((s) => s.nameEn).sort());
    expect(people).toHaveLength(demoPeople.length);
    for (const p of people) {
      const page = await personPage(owner, p.id), file = page?.file;
      expect([p.nameEn, normalizeSaudiIban(file?.iban ?? '')]).toEqual([p.nameEn, file?.iban]);
      expect([p.nameEn, (page?.month.length ?? 0) > 0]).toEqual([p.nameEn, true]);
    }
    const name = new Map(people.map((p) => [p.id, p.nameEn])), advances = await advancesBoard(owner);
    expect((await leaveBoard(owner)).leaves.filter((l) => l.state === 'asked').map((l) => name.get(l.staffId))).toEqual(['Rafiq Ahmed']);
    expect(advances.asks.map((a) => name.get(a.staffId))).toEqual(['Salim Noor']);
    expect(advances.people.filter((p) => p.given).map((p) => [p.nameEn, p.rest])).toEqual([['Ashraf Ali', demoAdvance.amount - demoAdvance.monthly]]);

    // Last month's pay is agreed to and paid; this month's works itself out from what the workshop finished.
    const month = await payMonth(owner, null);
    const last = await payMonth(owner, month?.before ?? null);
    expect(last?.approved?.slips).toHaveLength(demoPeople.length);
    expect(last?.approved?.slips.every((s) => s.paidOn && s.net === s.gross - s.insurance - s.instalment - s.taken)).toBe(true);
    expect(last?.sums.net).toBe(last?.approved?.slips.reduce((sum, s) => sum + s.net, 0));
    expect(month).toMatchObject({ unfiled: 0 });
    expect(month?.draft?.lines).toHaveLength(demoPeople.length);
  });
});

describe('demo accounts', () => {
  it('have six whole months behind them, each with a profit, and say what the other sections say', async () => {
    const owner = await demoOwner(), today = riyadhDay(new Date()), view = await monthView(owner, null), before = await monthView(owner, monthAfter(monthOf(today), -1));
    expect(before.chart.map((m) => m.month)).toEqual([-6, -5, -4, -3, -2, -1].map((n) => monthAfter(monthOf(today), n)));
    for (const m of before.chart) expect([m.month, m.sales > 0, m.profit > 0]).toEqual([m.month, true, true]);
    expect(before.costs.map((c) => c.key)).toEqual(expect.arrayContaining(['wages', 'rent', 'power']));
    expect(view.ways).toMatchObject({ vat: true, team: true, buy: true, stock: true, retail: true });
    expect(view.unpricedCm).toBe(0);

    // Its drawers, its suppliers and its wages: the ledger has them as their own pages do.
    const boxes = await boxesView(owner);
    for (const d of boxes.drawers) {
      const said = await withTenant(DEMO_TENANT_ID, (tx) => tx.booksLine.aggregate({ where: { account: 'cash', branchId: d.id }, _sum: { amount: true } }));
      expect([d.nameEn, said._sum.amount]).toEqual([d.nameEn, d.held]);
    }
    expect(boxes.owes).toMatchObject({ suppliers: (await billList(owner, null)).owed, wages: 0 });
    expect(boxes.bank).toBeGreaterThan(0);
    expect(boxes.ahead?.rows.length).toBeGreaterThan(5);
    expect((await filesView(owner, null)).accounts.reduce((s, a) => s + a.balance, 0)).toBe(0);

    // One of what comes every month waits to be recorded, two companies owe, and each order says what it earned.
    if (today.slice(8) > '12') expect((await expensesView(owner, null)).again.map((a) => a.what)).toEqual(demoMonthly.filter((m) => m.waits).map((m) => m.what));
    expect((await owedView(owner)).orders.map((o) => [o.number, o.reminded?.times ?? 0, o.company])).toEqual([[1024, 1, true], [1030, 0, true]]);
    const orders = await ordersView(owner, before.month);
    expect(orders.orders.length).toBeGreaterThan(3);
    expect(orders.sum.known).toBe(orders.orders.length);
  });
});

describe('demo marketing', () => {
  it('has whom to write to, a campaign that went out, offers that run and the occasions its customers told', async () => {
    const owner = await demoOwner(), groups = await groupsView(owner);
    expect(groups).toMatchObject({ customers: demoCustomers.length + demoSeasonCustomers.length });
    expect(groups.reachable).toBeGreaterThan(5);
    // The boys measured for last Eid grew; everybody who agreed got the winter's message sixteen days ago, and may get another.
    const kids = await groupView(owner, 'kids');
    expect(kids.rows.map((r) => r.name)).toEqual(expect.arrayContaining(['بندر المطيري', 'ناصر السبيعي', 'ياسر القرني']));
    expect(groups.groups.find((g) => g.group === 'all')).toMatchObject({ people: groups.customers, resting: 0 });

    const { rows, byHand } = await campaignsView(owner);
    expect(byHand).toBe(false);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ people: groups.reachable, sent: groups.reachable, waiting: 0, failed: 0, stopped: 0 });

    const offers = await offersView(owner);
    expect(offers.offers.map((o) => [o.kind, o.active && !o.over])).toEqual([['every', true], ['until', false], ['back', true]]);
    expect(offers.card).toMatchObject({ kind: 'card', every: 7 });

    const family = await familyView(owner);
    expect(family.occasions.map((o) => [o.customer.name, o.kind, o.pieces, o.order])).toEqual([['خالد الحربي', 'wedding', 6, null], ['ناصر السبيعي', 'graduation', 2, null]]);
    expect(family.boysDue).toBeGreaterThanOrEqual(4);

    // An Eid near enough to plan for: more is expected than the workshop can sew, with a last day to take orders.
    const season = await seasonView(owner);
    if (season.eid?.eid === 'fitr') expect(season.expected?.pieces).toBeGreaterThan(0);
  });
});
