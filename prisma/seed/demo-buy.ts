/**
 * The demo shop's purchasing: the suppliers of the sections' prototype (prototype-modules/js/data.js), what
 * was ordered from them since it was switched on, and what came. The rolls that came since the stock was
 * switched on are the stock's own (demo-stock.ts). Invented like the rest: the suppliers, their numbers,
 * their prices and their invoices.
 */
import { riyadhDay } from '../../src/domain/calendar';
import type { LineKind, LineUnit, ReturnReason } from '../../src/domain/modules/buy/order';
import { purchaseNumber, VAT_PERCENT } from '../../src/domain/order';
import type { PaymentMethod, Prisma } from '../../src/generated/prisma/client';
import { bringGoods, goodName, type DemoSizes } from './demo-retail';

const DAY_MS = 24 * 60 * 60 * 1000;
const RIYAL = 100;

/** Days since the shop switched its purchasing on. */
const ON_DAYS = 120;

export const demoSuppliers = [
  { key: 'najd', nameAr: 'مؤسسة نسيج نجد للأقمشة', nameEn: 'Najd Weave Fabrics Est.', person: 'أبو فهد', mobile: '+966500009901', place: 'البطحاء، الرياض', sells: 'أقمشة يابانية وكورية بالطاقة والكرتون', vatNumber: '300000000100003', creditDays: 30 },
  { key: 'gulf', nameAr: 'شركة أقمشة الخليج الشتوية', nameEn: 'Gulf Winter Fabrics Co.', person: 'سامي', mobile: '+966500009902', place: 'الخبر', sells: 'أصواف وأقمشة شتوية وقطن سويسري', vatNumber: '300000000200003', creditDays: 15 },
  { key: 'supplies', nameAr: 'لوازم الخياط', nameEn: 'Tailor’s Supplies', person: 'محمد', mobile: '+966500009903', place: 'البطحاء، الرياض', sells: 'حشوات، أزرار، طقاطق، خيوط، أكياس', vatNumber: '300000000300003', creditDays: 0 },
  { key: 'head', nameAr: 'مستودع الأشمغة', nameEn: 'Shemagh Warehouse', person: 'عبدالله', mobile: '+966500009904', place: 'البطحاء، الرياض', sells: 'أشمغة، غتر، عقل، ملابس داخلية', vatNumber: '300000000400003', creditDays: 0 },
] as const;

interface DemoLine {
  kind: LineKind;
  /** The Arabic name of the stock's cloth or supply, or a product's size by its key (demo-retail.ts) */
  name: string;
  unit: LineUnit;
  count: number;
  /** A roll's centimetres, or thousandths of a pack's unit; null for products, which come one by one */
  content: number | null;
  /** For one, before VAT, halalas */
  price: number;
  /** The dye lot its rolls came with, and how long each was; without one, before the stock was switched on */
  lot?: string;
}

export interface DemoPurchase {
  number: number;
  /** The showroom its products are for; the others are for the workshop */
  branch?: 'olaya' | 'malqa';
  supplier: (typeof demoSuppliers)[number]['key'];
  daysAgo: number;
  /** Days from the order to the day it was expected */
  expected: number;
  /** Days ago that it came; none while it is on its way */
  came?: number;
  /** One of the first line that was flawed, and came back changed this many days after */
  swapped?: { reason: ReturnReason; after: number };
  lines: DemoLine[];
  bill?: { number: string; paid?: { daysAgo: number; amount: number | 'all'; method: PaymentMethod } };
}

const WHITE = 'تويوبو ياباني أبيض ناصع';
const CREAM = 'تويوبو ياباني سكري';
const ROLL = 2250;
const cloth = (name: string, count: number, price: number, lot?: string): DemoLine => ({ kind: 'cloth', name, unit: 'roll', count, content: ROLL, price: Math.round(price * RIYAL), lot });
const supply = (name: string, unit: LineUnit, count: number, holds: number, price: number): DemoLine => ({ kind: 'supply', name, unit, count, content: holds * 1000, price: Math.round(price * RIYAL) });
const product = (name: string, count: number, price: number): DemoLine => ({ kind: 'goods', name, unit: 'piece', count, content: null, price: Math.round(price * RIYAL) });

export const demoPurchases: DemoPurchase[] = [
  { number: 1, supplier: 'najd', daysAgo: 118, expected: 3, came: 115, lines: [cloth(WHITE, 4, 452), cloth(CREAM, 3, 452)], bill: { number: 'NW-79120', paid: { daysAgo: 86, amount: 'all', method: 'bank_transfer' } } },
  { number: 2, supplier: 'supplies', daysAgo: 96, expected: 1, came: 95, lines: [supply('حشوة ياقة', 'pack', 2, 50, 140), supply('أزرار لؤلؤي', 'pack', 1, 1000, 95)], bill: { number: 'LK-1987', paid: { daysAgo: 95, amount: 'all', method: 'cash' } } },
  { number: 3, supplier: 'najd', daysAgo: 62, expected: 4, came: 58, swapped: { reason: 'flaw', after: 5 }, lines: [cloth(CREAM, 4, 465), cloth(WHITE, 4, 465)], bill: { number: 'NW-83644', paid: { daysAgo: 30, amount: 'all', method: 'bank_transfer' } } },
  { number: 4, supplier: 'gulf', daysAgo: 45, expected: 3, came: 41, lines: [cloth('صوف شتوي كحلي', 2, 1035), cloth('شتوي بني', 2, 540), cloth('قطن سويسري أبيض', 2, 1305)], bill: { number: 'GW-10532', paid: { daysAgo: 38, amount: 3000 * RIYAL, method: 'bank_transfer' } } },
  { number: 5, supplier: 'najd', daysAgo: 29, expected: 3, came: 26, lines: [cloth('كوري أبيض', 2, 351, 'KR-4410')], bill: { number: 'NW-86001' } },
  { number: 6, supplier: 'supplies', daysAgo: 16, expected: 1, came: 15, lines: [supply('طقاطق معدن', 'pack', 2, 1000, 120), supply('خيط أبيض، بكرة 5000 ياردة', 'spool', 24, 1, 9)], bill: { number: 'LK-2290', paid: { daysAgo: 15, amount: 'all', method: 'cash' } } },
  { number: 7, supplier: 'gulf', daysAgo: 15, expected: 3, came: 12, lines: [cloth('صوف شتوي رصاصي', 2, 1035, 'EN-774')], bill: { number: 'GW-10611' } },
  { number: 8, supplier: 'najd', daysAgo: 8, expected: 3, came: 6, lines: [cloth(WHITE, 3, 481.5, 'JP-2611')], bill: { number: 'NW-88417' } },
  {
    number: 9, supplier: 'head', branch: 'olaya', daysAgo: 6, expected: 2, came: 4, lines: [product('sirwal L', 24, 16.5), product('undershirt L', 24, 11.2), product('shemagh 60', 6, 79)],
    bill: { number: 'SH-3107', paid: { daysAgo: 4, amount: 'all', method: 'bank_transfer' } },
  },
  { number: 10, supplier: 'najd', daysAgo: 3, expected: 5, lines: [cloth(CREAM, 10, 481.5)] },
  { number: 11, supplier: 'gulf', daysAgo: 2, expected: 7, lines: [cloth('صوف شتوي كحلي', 4, 1035)] },
  { number: 12, supplier: 'head', branch: 'olaya', daysAgo: 1, expected: 4, lines: [product('shemagh 58', 12, 78), product('igal 52', 12, 41)] },
];

const netOf = (p: DemoPurchase): number => p.lines.reduce((sum, l) => sum + l.count * l.price, 0);
/** What it comes to with VAT. */
export const demoPurchaseTotal = (p: DemoPurchase): number => netOf(p) + Math.round((netOf(p) * VAT_PERCENT) / 100);

/** Switched on in the demo shop after its stock and its products. `owner` orders and pays, and receives what the showrooms sell; `keeper` receives the rest. */
export async function seedBuy(tx: Prisma.TransactionClient, tenantId: string, who: { owner: string; keeper: string; branches: Map<string, string>; sizes: DemoSizes }, now: number): Promise<void> {
  const at = (daysAgo: number, minutes = 0) => new Date(now - daysAgo * DAY_MS + minutes * 60_000);
  const day = (daysAgo: number) => new Date(`${riyadhDay(at(daysAgo))}T00:00:00Z`);
  await tx.tenantModule.create({ data: { tenantId, module: 'buy', onAt: at(ON_DAYS) } });
  const suppliers = new Map<string, { id: string; creditDays: number }>();
  for (const { key, ...s } of demoSuppliers) suppliers.set(key, await tx.buySupplier.create({ data: { tenantId, ...s, createdAt: at(ON_DAYS) }, select: { id: true, creditDays: true } }));
  const goods = new Map([
    ...(await tx.stockCloth.findMany({ where: { tenantId }, select: { id: true, nameAr: true, nameEn: true } })),
    ...(await tx.stockSupply.findMany({ where: { tenantId }, select: { id: true, nameAr: true, nameEn: true } })),
  ].map((g) => [g.nameAr, g]));

  for (const p of demoPurchases) {
    const supplier = suppliers.get(p.supplier);
    if (!supplier) throw new Error(`Demo purchasing: no supplier ${p.supplier}`);
    const branchId = who.branches.get(p.branch ?? 'workshop') ?? '';
    const order = await tx.buyOrder.create({
      data: {
        tenantId, number: p.number, supplierId: supplier.id, branchId, vatPercent: VAT_PERCENT, expectedOn: day(p.daysAgo - p.expected), askedOn: day(p.daysAgo - p.expected), sentAt: at(p.daysAgo, 10),
        doneAt: p.came === undefined ? null : at(p.came - (p.swapped?.after ?? 0)), staffId: who.owner, createdAt: at(p.daysAgo),
      },
      select: { id: true },
    });
    const lines: (DemoLine & { id: string })[] = [];
    for (const [position, l] of p.lines.entries()) {
      const good = l.kind === 'goods' ? goodName(who.sizes, l.name) : goods.get(l.name);
      if (!good) throw new Error(`Demo purchasing: nothing called ${l.name} in the stock`);
      const of = 'sizeId' in good ? { kind: 'other', goodsId: good.sizeId } : { kind: l.kind, stockId: good.id };
      const { id } = await tx.buyLine.create({ data: { tenantId, orderId: order.id, position, ...of, nameAr: good.nameAr, nameEn: good.nameEn, unit: l.unit, count: l.count, content: l.content, price: l.price }, select: { id: true } });
      lines.push({ ...l, id });
    }
    if (p.came === undefined) continue;
    const keeper = p.branch ? who.owner : who.keeper;

    const total = demoPurchaseTotal(p);
    const bill = p.bill && (await tx.buyBill.create({
      data: { tenantId, supplierId: supplier.id, kind: 'invoice', number: p.bill.number, day: day(p.came), dueOn: day(p.came - supplier.creditDays), total, vat: total - netOf(p), staffId: who.owner, createdAt: at(p.came) },
      select: { id: true },
    }));
    const receipt = await tx.buyReceipt.create({ data: { tenantId, orderId: order.id, at: at(p.came), staffId: keeper, theirNumber: p.bill?.number, billId: bill?.id }, select: { id: true } });
    const move = { tenantId, receiptId: receipt.id, staffId: keeper };
    const shelf = await bringGoods(tx, tenantId, who.sizes, { branchId, ref: purchaseNumber(p.number), staffId: keeper, at: at(p.came), lines: lines.filter((l) => l.kind === 'goods').map((l) => ({ good: l.name, count: l.count, each: l.price })) });
    for (const l of lines) {
      if (l.kind === 'goods') {
        // One piece is a thousand thousandths, as purchasing counts everything but cloth.
        await tx.buyMove.create({ data: { ...move, lineId: l.id, kind: 'in', count: l.count, content: 1000, shelfMove: shelf.shift(), at: at(p.came) } });
        continue;
      }
      // Rolls that came once the stock was on are those it has: their numbers, and how long they were.
      const rolls = l.lot ? await tx.stockRoll.findMany({ where: { tenantId, lot: l.lot, cloth: { nameAr: l.name } }, orderBy: [{ lengthCm: 'desc' }, { number: 'asc' }], take: l.count, select: { number: true, lot: true, lengthCm: true } }) : [];
      if (l.lot && rolls.length !== l.count) throw new Error(`Demo purchasing: ${rolls.length} rolls of ${l.lot}, not ${l.count}`);
      if (rolls.length) await tx.buyMove.createMany({ data: rolls.map((r) => ({ ...move, lineId: l.id, kind: 'in', count: 1, content: r.lengthCm, roll: r.number, lot: r.lot, at: at(p.came ?? 0) })) });
      else await tx.buyMove.create({ data: { ...move, lineId: l.id, kind: 'in', count: l.count, content: l.content, at: at(p.came) } });
    }
    const [first] = lines;
    if (p.swapped && first) {
      await tx.buyMove.create({ data: { ...move, lineId: first.id, kind: 'swap', count: -1, reason: p.swapped.reason, staffId: who.owner, at: at(p.came, 60) } });
      const again = await tx.buyReceipt.create({ data: { tenantId, orderId: order.id, at: at(p.came - p.swapped.after), staffId: who.keeper, noBill: true }, select: { id: true } });
      await tx.buyMove.create({ data: { ...move, receiptId: again.id, lineId: first.id, kind: 'in', count: 1, content: first.content, at: at(p.came - p.swapped.after) } });
    }
    const paid = p.bill?.paid;
    if (bill && paid) await tx.buyPayment.create({ data: { tenantId, supplierId: supplier.id, billId: bill.id, amount: paid.amount === 'all' ? total : paid.amount, method: paid.method, paidOn: day(paid.daysAgo), staffId: who.owner, at: at(paid.daysAgo, 30) } });
  }
  await tx.counter.create({ data: { tenantId, name: 'purchase', value: Math.max(...demoPurchases.map((p) => p.number)) } });
}
