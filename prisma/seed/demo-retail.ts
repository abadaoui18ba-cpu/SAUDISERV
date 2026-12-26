/**
 * What the demo shop sells beside what it makes: its items, what was on its shelves when it switched the section on,
 * and what it sold since. What came was ordered from a supplier (demo-buy.ts). Invented like the rest: the items'
 * prices, what they cost and how many there are. The names and sizes are those of Khayt's ready list, and one is the
 * shop's own.
 */
import { costsAfter } from '../../src/domain/modules/retail/cost';
import { lineName, sizeName, type GoodsUnit } from '../../src/domain/modules/retail/item';
import type { GoodsGroup } from '../../src/domain/modules/retail/ready';
import { lineOf } from '../../src/domain/modules/retail/sale';
import type { PaymentMethod, Prisma } from '../../src/generated/prisma/client';

const DAY_MS = 24 * 60 * 60 * 1000;
const RIYAL = 100;

/** Days since the shop switched its products on, and counted them. */
const ON_DAYS = 52;

type Showroom = 'olaya' | 'malqa';

export interface DemoGood {
  key: string;
  /** The one of Khayt's ready list; null for the shop's own */
  ready: string | null;
  group: GoodsGroup;
  nameAr: string;
  nameEn: string;
  unit: GoodsUnit;
  /** Riyals: with VAT, and what one costs before VAT; null where nobody typed it */
  price: number;
  cost: number | null;
  /** Of each size in a showroom: pieces, or metres */
  min: number | null;
  /** Each size, and what the first count found of it in each showroom; null where nobody counted it */
  sizes: { label: string | null; olaya: number | null; malqa: number | null }[];
}

const size = (label: string | null, olaya: number | null, malqa: number | null) => ({ label, olaya, malqa });

export const demoGoods: DemoGood[] = [
  { key: 'shemagh', ready: 'shemagh', group: 'head', nameAr: 'شماغ أحمر', nameEn: 'Red shemagh', unit: 'piece', price: 145, cost: 78, min: 3, sizes: [size('55', 5, 4), size('58', 6, 5), size('60', 7, 4), size('62', 4, 3)] },
  { key: 'ghutra', ready: 'ghutra', group: 'head', nameAr: 'غترة بيضاء', nameEn: 'White ghutra', unit: 'piece', price: 115, cost: 58, min: 3, sizes: [size('55', 4, 4), size('58', 8, 6), size('60', 6, 5)] },
  { key: 'igal', ready: 'igal', group: 'head', nameAr: 'عقال', nameEn: 'Igal', unit: 'piece', price: 85, cost: 41, min: 3, sizes: [size('50', 4, 3), size('51', 5, 4), size('52', 6, 5), size('53', 5, 4)] },
  { key: 'cap', ready: 'cap', group: 'head', nameAr: 'طاقية', nameEn: 'Taqiyah cap', unit: 'piece', price: 20, cost: 8, min: 6, sizes: [size('20', 14, 12), size('21', 18, 4), size('22', 15, 10)] },
  { key: 'sirwal', ready: 'longSirwal', group: 'under', nameAr: 'سروال طويل', nameEn: 'Long sirwal', unit: 'piece', price: 35, cost: 16, min: 6, sizes: [size('M', 16, 12), size('L', 20, 14), size('XL', 14, 11)] },
  { key: 'undershirt', ready: 'undershirt', group: 'under', nameAr: 'فنيلة', nameEn: 'Undershirt', unit: 'piece', price: 25, cost: 11, min: 6, sizes: [size('M', 18, 12), size('L', 22, 15), size('XL', 16, 10)] },
  { key: 'cufflinks', ready: 'cufflinks', group: 'access', nameAr: 'كبك', nameEn: 'Cufflinks', unit: 'piece', price: 95, cost: 44, min: 4, sizes: [size(null, 9, 8)] },
  { key: 'pen', ready: 'pen', group: 'access', nameAr: 'قلم', nameEn: 'Pen', unit: 'piece', price: 120, cost: 66, min: null, sizes: [size(null, 5, 3)] },
  { key: 'eastern', ready: 'eastern', group: 'feet', nameAr: 'حذاء شرقي', nameEn: 'Traditional sandals', unit: 'piece', price: 240, cost: 138, min: 2, sizes: [size('41', 3, 2), size('42', 4, 3), size('43', 4, 3), size('44', 3, 2)] },
  { key: 'perfume', ready: 'perfume', group: 'scent', nameAr: 'عطر', nameEn: 'Perfume', unit: 'piece', price: 190, cost: 92, min: 3, sizes: [size(null, 8, 6)] },
  { key: 'cloth', ready: 'cloth', group: 'cloth', nameAr: 'قماش بالمتر', nameEn: 'Cloth by the metre', unit: 'metre', price: 45, cost: 21.4, min: 10, sizes: [size(null, 45, 38)] },
  { key: 'gift', ready: 'giftSet', group: 'gifts', nameAr: 'طقم هدية', nameEn: 'Gift set', unit: 'piece', price: 320, cost: null, min: null, sizes: [size(null, 4, null)] },
  { key: 'spray', ready: null, group: 'other', nameAr: 'معطّر ملابس', nameEn: 'Clothes spray', unit: 'piece', price: 38, cost: 17, min: 4, sizes: [size(null, 12, 10)] },
];

export interface DemoSale {
  number: number;
  daysAgo: number;
  branch: Showroom;
  method: PaymentMethod;
  /** Their last four digits (demo-shop.ts); nobody's name is on the others */
  customer?: string;
  /** The order it was sold with */
  withOrder?: number;
  /** The item, its size, and how many pieces or metres */
  lines: [key: string, label: string | null, quantity: number][];
}

/** The first number of its sales: the ones after its orders (demo-shop.ts). */
const FIRST = 1049;

const sales: Omit<DemoSale, 'number'>[] = [
  { daysAgo: 50, branch: 'olaya', method: 'mada', lines: [['shemagh', '58', 1], ['igal', '52', 1]] },
  { daysAgo: 49, branch: 'malqa', method: 'cash', lines: [['cap', '21', 2], ['undershirt', 'L', 3]] },
  { daysAgo: 47, branch: 'olaya', method: 'mada', lines: [['perfume', null, 1]] },
  { daysAgo: 45, branch: 'olaya', method: 'cash', lines: [['sirwal', 'L', 3], ['undershirt', 'L', 3]] },
  { daysAgo: 43, branch: 'malqa', method: 'mada', lines: [['ghutra', '58', 1], ['igal', '51', 1], ['cap', '21', 1]] },
  { daysAgo: 41, branch: 'olaya', method: 'mada', lines: [['cloth', null, 7]] },
  { daysAgo: 40, branch: 'olaya', method: 'bank_transfer', lines: [['gift', null, 2]] },
  { daysAgo: 38, branch: 'malqa', method: 'mada', lines: [['eastern', '42', 1]] },
  { daysAgo: 36, branch: 'olaya', method: 'mada', lines: [['shemagh', '58', 1], ['ghutra', '58', 1], ['igal', '52', 1], ['cap', '21', 2]] },
  { daysAgo: 34, branch: 'olaya', method: 'cash', lines: [['cufflinks', null, 1]] },
  { daysAgo: 32, branch: 'malqa', method: 'mada', lines: [['perfume', null, 1], ['spray', null, 1]] },
  { daysAgo: 30, branch: 'olaya', method: 'mada', lines: [['sirwal', 'M', 2], ['undershirt', 'M', 2], ['cap', '20', 2]] },
  { daysAgo: 28, branch: 'malqa', method: 'mada', lines: [['shemagh', '58', 1], ['igal', '52', 1]] },
  { daysAgo: 26, branch: 'olaya', method: 'mada', customer: '4821', withOrder: 1027, lines: [['shemagh', '60', 1], ['igal', '53', 1], ['cufflinks', null, 1]] },
  { daysAgo: 24, branch: 'olaya', method: 'cash', lines: [['cloth', null, 3.5]] },
  { daysAgo: 22, branch: 'malqa', method: 'mada', lines: [['cap', '21', 2], ['sirwal', 'L', 2]] },
  { daysAgo: 20, branch: 'olaya', method: 'mada', lines: [['eastern', '43', 1], ['spray', null, 1]] },
  { daysAgo: 18, branch: 'olaya', method: 'mada', lines: [['shemagh', '58', 2], ['igal', '52', 2]] },
  { daysAgo: 16, branch: 'malqa', method: 'mada', lines: [['ghutra', '60', 1], ['pen', null, 1]] },
  { daysAgo: 14, branch: 'olaya', method: 'mada', lines: [['undershirt', 'L', 4], ['sirwal', 'L', 4]] },
  { daysAgo: 12, branch: 'olaya', method: 'cash', lines: [['shemagh', '58', 1], ['igal', '52', 1], ['cap', '22', 2]] },
  { daysAgo: 11, branch: 'malqa', method: 'mada', lines: [['shemagh', '60', 1], ['igal', '51', 1]] },
  { daysAgo: 9, branch: 'olaya', method: 'mada', lines: [['perfume', null, 2]] },
  { daysAgo: 8, branch: 'malqa', method: 'cash', lines: [['cap', '21', 1], ['undershirt', 'XL', 3]] },
  { daysAgo: 7, branch: 'olaya', method: 'bank_transfer', lines: [['gift', null, 1], ['pen', null, 1]] },
  { daysAgo: 5, branch: 'olaya', method: 'mada', lines: [['ghutra', '58', 2], ['igal', '51', 1]] },
  { daysAgo: 4, branch: 'malqa', method: 'mada', lines: [['eastern', '43', 1], ['spray', null, 2]] },
  { daysAgo: 3, branch: 'olaya', method: 'mada', customer: '2087', lines: [['shemagh', '55', 1], ['igal', '50', 1]] },
  { daysAgo: 2, branch: 'olaya', method: 'cash', lines: [['sirwal', 'XL', 2], ['undershirt', 'XL', 2], ['cap', '21', 1]] },
  { daysAgo: 1, branch: 'olaya', method: 'mada', lines: [['perfume', null, 1], ['cufflinks', null, 1]] },
  { daysAgo: 0, branch: 'olaya', method: 'mada', lines: [['shemagh', '60', 1], ['igal', '52', 1], ['cap', '21', 1]] },
  { daysAgo: 0, branch: 'malqa', method: 'cash', lines: [['cufflinks', null, 1]] },
];

/** The oldest first, numbered as they were made. */
export const demoSales: DemoSale[] = sales.map((s, i) => ({ number: FIRST + i, ...s }));

/** A size of an item, as the sales and the purchase orders name it: "shemagh 58", "pen". */
export const goodKey = (key: string, label: string | null): string => (label === null ? key : `${key} ${label}`);

export type DemoSizes = Map<string, { sizeId: string; itemId: string; label: string | null; good: DemoGood }>;

/** The lines of a sale, as the counter prices them, with the size and what leaves its shelf. */
export function demoSaleLines(sale: DemoSale, sizes: DemoSizes): { nameAr: string; nameEn: string | null; quantity: number; unitPrice: number; total: number; sizeId: string; moved: number }[] {
  return sale.lines.map(([key, label, count]) => {
    const found = sizes.get(goodKey(key, label));
    if (!found) throw new Error(`Demo sale ${sale.number}: no ${key} ${label ?? ''}`);
    const { good, sizeId } = found, moved = good.unit === 'metre' ? Math.round(count * 100) : count;
    return { ...lineName(good, label, good.unit, moved), ...lineOf(good.price * RIYAL, moved, good.unit), sizeId, moved };
  });
}

/** Switched on in the demo shop, with its items, what each costs, and the first count of its shelves. */
export async function seedGoods(tx: Prisma.TransactionClient, tenantId: string, who: { counter: string; branches: Map<string, string> }, now: number): Promise<DemoSizes> {
  const onAt = new Date(now - ON_DAYS * DAY_MS), countedAt = new Date(onAt.getTime() + 60 * 60_000), sizes: DemoSizes = new Map();
  await tx.tenantModule.create({ data: { tenantId, module: 'retail', onAt } });
  for (const good of demoGoods) {
    const { id: itemId } = await tx.retailItem.create({
      data: { tenantId, group: good.group, ready: good.ready, nameAr: good.nameAr, nameEn: good.nameEn, unit: good.unit, price: good.price * RIYAL, min: good.min === null ? null : good.unit === 'metre' ? good.min * 100 : good.min, createdAt: onAt },
      select: { id: true },
    });
    if (good.cost !== null) await tx.retailCost.create({ data: { tenantId, itemId, since: onAt, each: Math.round(good.cost * RIYAL), cost: Math.round(good.cost * RIYAL) } });
    for (const [position, s] of good.sizes.entries()) {
      const { id: sizeId } = await tx.retailSize.create({ data: { tenantId, itemId, label: s.label, position }, select: { id: true } });
      sizes.set(goodKey(good.key, s.label), { sizeId, itemId, label: s.label, good });
      for (const branch of ['olaya', 'malqa'] as const) {
        const found = s[branch], branchId = who.branches.get(branch) ?? '';
        if (found === null) continue;
        await tx.retailMove.create({ data: { tenantId, sizeId, branchId, kind: 'start', quantity: good.unit === 'metre' ? found * 100 : found, staffId: who.counter, at: countedAt } });
        await tx.retailShelf.update({ where: { tenantId_sizeId_branchId: { tenantId, sizeId, branchId } }, data: { countedAt, knownSince: countedAt } });
      }
    }
  }
  return sizes;
}

/** What a supplier brought to a showroom at a price before VAT: its movements, and what one costs from then on. */
export async function bringGoods(tx: Prisma.TransactionClient, tenantId: string, sizes: DemoSizes, came: { branchId: string; ref: string; staffId: string; at: Date; lines: { good: string; count: number; each: number }[] }): Promise<string[]> {
  const ids: string[] = [];
  for (const l of came.lines) {
    const found = sizes.get(l.good);
    if (!found) throw new Error(`Demo products: no ${l.good}`);
    const { sizeId, itemId } = found, last = await tx.retailCost.findFirst({ where: { tenantId, itemId }, orderBy: [{ since: 'desc' }, { id: 'desc' }], select: { cost: true } });
    const had = await tx.retailMove.aggregate({ where: { tenantId, size: { itemId }, OR: [{ at: { lt: came.at } }, { id: { in: ids } }] }, _sum: { quantity: true } });
    const { id } = await tx.retailMove.create({ data: { tenantId, sizeId, branchId: came.branchId, kind: 'in', quantity: l.count, ref: came.ref, staffId: came.staffId, at: came.at }, select: { id: true } });
    const [, cost] = costsAfter([{ came: null, had: 0, each: last?.cost ?? null }, { came: l.count, had: had._sum.quantity ?? 0, each: l.each }]);
    await tx.retailCost.create({ data: { tenantId, itemId, since: came.at, moveId: id, each: l.each, cost: cost ?? null } });
    ids.push(id);
  }
  return ids;
}

/** What a purchase order calls a size: "شماغ أحمر (58)". */
export function goodName(sizes: DemoSizes, good: string): { sizeId: string; nameAr: string; nameEn: string | null } {
  const found = sizes.get(good);
  if (!found) throw new Error(`Demo products: no ${good}`);
  return { sizeId: found.sizeId, ...sizeName(found.good, found.label) };
}
