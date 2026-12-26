/**
 * The demo shop's stock: the cloths and supplies of the sections' prototype (prototype-modules/js/data.js),
 * with the demo orders' own cuts. Invented like the rest of the demo shop: the lots, the lengths, the
 * prices and what a thobe takes. A real shop types its own.
 */
import type { StudioCloth } from '../../src/domain/modules/stock/cloth';
import type { SupplyUnit } from '../../src/domain/amounts';
import type { Prisma } from '../../src/generated/prisma/client';

const DAY_MS = 24 * 60 * 60 * 1000;
const CM = (metres: number) => Math.round(metres * 100);
const studio = (cloth: StudioCloth['cloth'], colour: string): StudioCloth => ({ cloth, colour, pattern: 'plain' });

/** Days since the shop switched its stock on. */
const ON_DAYS = 40;

/** What each garment takes, metres; its garment type's code. The others aren't typed: the stock then says nothing of them. */
export const demoNeeds: { code: string; metres: number; steps: { upToCm: number; metres: number }[] }[] = [
  { code: 'thobe', metres: 3.5, steps: [{ upToCm: 145, metres: 3.2 }] },
  { code: 'kid_thobe', metres: 2.5, steps: [] },
];

export interface DemoCloth {
  key: string;
  nameAr: string;
  nameEn: string;
  origin: string;
  supplier: string;
  studio: StudioCloth | null;
  /** Metres */
  min: number | null;
  /** What a metre cost, riyals */
  cost: number;
  /** As they came in; `counted`: what a count found later was left of it, metres */
  rolls: { daysAgo: number; lot: string; metres: number; counted?: { daysAgo: number; left: number } }[];
}

const NAJD = 'مؤسسة نسيج نجد للأقمشة';
const GULF = 'شركة أقمشة الخليج الشتوية';

export const demoCloths: DemoCloth[] = [
  {
    key: 'white', nameAr: 'تويوبو ياباني أبيض ناصع', nameEn: 'Toyobo Japanese, bright white', origin: 'ياباني', supplier: NAJD, studio: studio('jp', 'W-01'), min: 70, cost: 21.4,
    rolls: [{ daysAgo: 13, lot: 'JP-2598', metres: 2.1 }, { daysAgo: 13, lot: 'JP-2598', metres: 9.2 }, { daysAgo: 6, lot: 'JP-2611', metres: 22.5 }, { daysAgo: 6, lot: 'JP-2611', metres: 22.5 }, { daysAgo: 6, lot: 'JP-2611', metres: 22.5 }],
  },
  {
    key: 'cream', nameAr: 'تويوبو ياباني سكري', nameEn: 'Toyobo Japanese, cream', origin: 'ياباني', supplier: NAJD, studio: studio('jp', 'C-11'), min: 70, cost: 21.4,
    rolls: [{ daysAgo: 13, lot: 'JP-2570', metres: 6.8 }, { daysAgo: 13, lot: 'JP-2570', metres: 15.5 }],
  },
  {
    key: 'soft', nameAr: 'شيكيبو ياباني أبيض، نص واقف', nameEn: 'Shikibo Japanese white, half-stiff', origin: 'ياباني', supplier: NAJD, studio: studio('jp', 'W-02'), min: 35, cost: 27.8,
    rolls: [{ daysAgo: ON_DAYS, lot: 'SK-0917', metres: 21.6 }, { daysAgo: 13, lot: 'SK-0932', metres: 22.5 }, { daysAgo: 13, lot: 'SK-0932', metres: 22.5 }],
  },
  { key: 'navy', nameAr: 'تويوبو ياباني كحلي', nameEn: 'Toyobo Japanese, navy', origin: 'ياباني', supplier: NAJD, studio: studio('jp', 'B-36'), min: null, cost: 21.4, rolls: [{ daysAgo: ON_DAYS, lot: 'JP-2544', metres: 22.5 }] },
  {
    key: 'korean', nameAr: 'كوري أبيض', nameEn: 'Korean, white', origin: 'كوري', supplier: NAJD, studio: null, min: 45, cost: 15.6,
    rolls: [
      { daysAgo: 26, lot: 'KR-4391', metres: 1.6, counted: { daysAgo: 11, left: 1.2 } },
      { daysAgo: 26, lot: 'KR-4410', metres: 13.3, counted: { daysAgo: 11, left: 13.3 } },
      { daysAgo: 26, lot: 'KR-4410', metres: 22.5, counted: { daysAgo: 11, left: 22.5 } },
      { daysAgo: 26, lot: 'KR-4410', metres: 22.5, counted: { daysAgo: 11, left: 22.5 } },
    ],
  },
  {
    key: 'swiss', nameAr: 'قطن سويسري أبيض', nameEn: 'Swiss cotton, white', origin: 'سويسري', supplier: GULF, studio: studio('sw', 'W-01'), min: 20, cost: 58,
    rolls: [{ daysAgo: ON_DAYS, lot: 'CH-097', metres: 8.1 }, { daysAgo: ON_DAYS, lot: 'CH-118', metres: 22.5 }, { daysAgo: 13, lot: 'CH-118', metres: 8.4 }, { daysAgo: 13, lot: 'CH-118', metres: 19 }],
  },
  { key: 'woolNavy', nameAr: 'صوف شتوي كحلي', nameEn: 'Winter wool blend, navy', origin: 'إنجليزي مخلوط', supplier: GULF, studio: studio('wl', 'B-36'), min: 35, cost: 46, rolls: [{ daysAgo: 25, lot: 'EN-771', metres: 3.1 }, { daysAgo: 25, lot: 'EN-771', metres: 8.2 }] },
  { key: 'woolGrey', nameAr: 'صوف شتوي رصاصي', nameEn: 'Winter wool blend, grey', origin: 'إنجليزي مخلوط', supplier: GULF, studio: studio('wl', 'G-26'), min: 25, cost: 46, rolls: [{ daysAgo: 12, lot: 'EN-774', metres: 16.9 }, { daysAgo: 12, lot: 'EN-774', metres: 22.5 }] },
  { key: 'brown', nameAr: 'شتوي بني', nameEn: 'Winter, brown', origin: 'صيني', supplier: GULF, studio: studio('wl', 'N-43'), min: 20, cost: 24, rolls: [{ daysAgo: ON_DAYS, lot: 'CN-3302', metres: 6 }, { daysAgo: ON_DAYS, lot: 'CN-3302', metres: 20.7 }] },
];

/** What the orders cut since were cut from: the dye lot of a cloth, and the metres. Order 1027 on. */
export const demoCuts: { order: number; cloth: string; lot: string; metres: number }[] = [
  { order: 1027, cloth: 'swiss', lot: 'CH-097', metres: 7 },
  { order: 1033, cloth: 'navy', lot: 'JP-2544', metres: 7 },
  { order: 1035, cloth: 'soft', lot: 'SK-0917', metres: 7 },
  { order: 1036, cloth: 'swiss', lot: 'CH-118', metres: 21 },
  { order: 1041, cloth: 'soft', lot: 'SK-0917', metres: 5 },
  { order: 1042, cloth: 'soft', lot: 'SK-0917', metres: 7 },
];

/** Cloth the customers brought themselves; `back`: what went back to them. */
export const demoOwnCloth: { order: number; what: string; metres: number; back?: number }[] = [
  { order: 1038, what: 'وبر بني', metres: 4.5 },
  { order: 1039, what: 'كريب أسود', metres: 4, back: 0.5 },
];

/** The school brings its uniforms' cloth ready from its own supplier; and so do the companies. */
export const demoNoCloth = [1044, 1048];

/** Quantities in the supply's unit; `per`: what one thobe takes. `left`: what there is now; `bought`: what of it came since (demo-buy.ts). */
export const demoSupplies: { nameAr: string; nameEn: string; unit: SupplyUnit; left: number; min: number; per: number; bought?: { daysAgo: number; quantity: number } }[] = [
  { nameAr: 'حشوة ياقة', nameEn: 'Collar interlining', unit: 'metre', left: 38, min: 40, per: 0.15 },
  { nameAr: 'حشوة كبك', nameEn: 'Cuff interlining', unit: 'metre', left: 55, min: 30, per: 0.1 },
  { nameAr: 'طقاطق معدن', nameEn: 'Metal snaps', unit: 'piece', left: 2400, min: 800, per: 4, bought: { daysAgo: 15, quantity: 2000 } },
  { nameAr: 'أزرار لؤلؤي', nameEn: 'Pearl buttons', unit: 'piece', left: 620, min: 600, per: 5 },
  { nameAr: 'سحّابات 20 سم', nameEn: 'Zippers, 20 cm', unit: 'piece', left: 310, min: 100, per: 0 },
  { nameAr: 'خيط أبيض، بكرة 5000 ياردة', nameEn: 'White thread, 5,000 yd cone', unit: 'spool', left: 46, min: 20, per: 0.04, bought: { daysAgo: 15, quantity: 24 } },
  { nameAr: 'خيط تطريز', nameEn: 'Embroidery thread', unit: 'spool', left: 18, min: 12, per: 0 },
  { nameAr: 'أكياس ثياب', nameEn: 'Garment bags', unit: 'piece', left: 190, min: 150, per: 1 },
  { nameAr: 'ليبل المحل', nameEn: 'Shop labels', unit: 'piece', left: 880, min: 300, per: 1 },
];

/** Switched on in the demo shop, with its cloths, rolls, supplies and everything that moved. `keeper`: who takes rolls in, cuts and counts. */
export async function seedStock(tx: Prisma.TransactionClient, tenantId: string, keeper: string, companies: readonly number[], now: number): Promise<void> {
  const at = (daysAgo: number) => new Date(now - daysAgo * DAY_MS);
  await tx.tenantModule.create({ data: { tenantId, module: 'stock', onAt: at(ON_DAYS) } });

  const garments = await tx.garmentType.findMany({ where: { tenantId }, select: { id: true, code: true } });
  await tx.stockNeed.createMany({
    data: demoNeeds.map((n) => ({
      tenantId, garmentTypeId: garments.find((g) => g.code === n.code)?.id ?? '', cm: CM(n.metres), steps: n.steps.map((s) => ({ upToMm: s.upToCm * 10, cm: CM(s.metres) })),
    })),
  });

  const clothIds = new Map<string, string>();
  for (const c of demoCloths) {
    const counted = c.rolls.every((r) => r.counted) ? c.rolls[0]?.counted : undefined;
    const row = await tx.stockCloth.create({
      data: {
        tenantId, nameAr: c.nameAr, nameEn: c.nameEn, origin: c.origin, supplier: c.supplier, ...(c.studio ?? {}), rollCm: CM(22.5), minCm: c.min === null ? null : CM(c.min),
        countedAt: counted ? at(counted.daysAgo) : null, createdAt: at(ON_DAYS),
      },
    });
    clothIds.set(c.key, row.id);
  }
  // Numbered as they came in.
  const rolls = demoCloths.flatMap((c) => c.rolls.map((r) => ({ ...r, cloth: c }))).sort((a, b) => b.daysAgo - a.daysAgo);
  const rollIds = new Map<string, string>();
  for (const [i, r] of rolls.entries()) {
    const row = await tx.stockRoll.create({
      data: { tenantId, clothId: clothIds.get(r.cloth.key) ?? '', number: i + 1, lot: r.lot, lengthCm: CM(r.metres), price: Math.round(r.cloth.cost * r.metres * 100), countedAt: r.counted ? at(r.counted.daysAgo) : null, createdAt: at(r.daysAgo) },
    });
    // The first roll of a lot is the one the demo's cuts come from.
    if (!rollIds.has(`${r.cloth.key} ${r.lot}`)) rollIds.set(`${r.cloth.key} ${r.lot}`, row.id);
    await tx.stockMove.create({ data: { tenantId, rollId: row.id, kind: 'in', cm: CM(r.metres), staffId: keeper, at: at(r.daysAgo) } });
    const difference = r.counted ? CM(r.counted.left) - CM(r.metres) : 0;
    if (r.counted && difference) await tx.stockMove.create({ data: { tenantId, rollId: row.id, kind: 'count', cm: difference, staffId: keeper, at: at(r.counted.daysAgo) } });
  }
  await tx.counter.create({ data: { tenantId, name: 'roll', value: rolls.length } });

  const noCloth = [...demoNoCloth, ...companies], numbers = [...demoCuts, ...demoOwnCloth].map((x) => x.order).concat(noCloth);
  const items = await tx.orderItem.findMany({ where: { tenantId, order: { number: { in: numbers } } }, select: { id: true, quantity: true, cutterId: true, order: { select: { number: true, createdAt: true } } } });
  const itemOf = (order: number) => {
    const item = items.find((i) => i.order.number === order);
    if (!item) throw new Error(`Demo stock: no order ${order}`);
    return item;
  };
  const cuts: { itemId: string; quantity: number; staffId: string | null; at: Date }[] = [];
  for (const c of demoCuts) {
    const item = itemOf(c.order);
    const done = await tx.orderEvent.findFirstOrThrow({ where: { tenantId, itemId: item.id, kind: 'stage_done', stage: 'cut' }, select: { at: true } });
    const rollId = rollIds.get(`${c.cloth} ${c.lot}`);
    const clothId = clothIds.get(c.cloth);
    if (!rollId || !clothId) throw new Error(`Demo stock: no roll of ${c.cloth} ${c.lot}`);
    await tx.stockMove.create({ data: { tenantId, rollId, kind: 'cut', cm: -CM(c.metres), itemId: item.id, staffId: item.cutterId, at: done.at } });
    await tx.stockItem.create({ data: { tenantId, itemId: item.id, source: 'cloth', clothId, cutAt: done.at } });
    cuts.push({ itemId: item.id, quantity: item.quantity, staffId: item.cutterId, at: done.at });
  }
  for (const o of demoOwnCloth) {
    const item = itemOf(o.order);
    await tx.stockItem.create({
      data: { tenantId, itemId: item.id, source: 'own', ownWhat: o.what, ownCm: CM(o.metres), ownAt: item.order.createdAt, ...(o.back === undefined ? {} : { backCm: CM(o.back), backAt: at(1) }) },
    });
  }
  await tx.stockItem.createMany({ data: noCloth.map((order) => ({ tenantId, itemId: itemOf(order).id, source: 'none' })) });

  const thousandths = (quantity: number) => Math.round(quantity * 1000);
  for (const s of demoSupplies) {
    const row = await tx.stockSupply.create({ data: { tenantId, nameAr: s.nameAr, nameEn: s.nameEn, unit: s.unit, perThobe: thousandths(s.per), min: thousandths(s.min), createdAt: at(ON_DAYS) } });
    const taken = s.per ? cuts.map((c) => ({ ...c, quantity: thousandths(s.per) * c.quantity })) : [];
    const bought = thousandths(s.bought?.quantity ?? 0);
    const all = taken.reduce((sum, t) => sum + t.quantity, thousandths(s.left)) - bought;
    await tx.stockSupplyMove.create({ data: { tenantId, supplyId: row.id, kind: 'in', quantity: all, staffId: keeper, at: at(ON_DAYS) } });
    if (s.bought) await tx.stockSupplyMove.create({ data: { tenantId, supplyId: row.id, kind: 'in', quantity: bought, staffId: keeper, at: at(s.bought.daysAgo) } });
    await tx.stockSupplyMove.createMany({ data: taken.map((t) => ({ tenantId, supplyId: row.id, kind: 'cut', quantity: -t.quantity, itemId: t.itemId, staffId: t.staffId, at: t.at })) });
  }
}
