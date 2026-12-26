import 'server-only';
import type { SupplyUnit } from '@/domain/amounts';
import { buys } from '@/domain/modules/buy/access';
import { needOf, type Need } from '@/domain/modules/buy/need';
import { ONE, toCome, vatOn, type LineUnit } from '@/domain/modules/buy/order';
import { VAT_PERCENT } from '@/domain/order';
import type { Viewer } from '../../permissions';
import { withTenant, type TenantDb } from '../../tenant';
import { assertModule } from '../gate';
import type { GoodsComing, StockGood } from '../registry';
import { assertReceives } from './access';
import { listsOf } from './lists';
import { loadOrders, STILL_OPEN } from './load';
import { lastBought, type LastBought } from './prices';

/*
 * What to order (decisions 435 and 498): what the stock and the products say is going under what the shop wants
 * to have, or that orders wait for, once what is on its way has come; by the supplier it was last bought from.
 */

type Name = { nameAr: string; nameEn: string | null };

/** What is on its way of each cloth, supply and product, by its id: the soonest first. Shown to whoever sees the stock: no amounts, no supplier. */
export async function coming(tx: TenantDb): Promise<Map<string, GoodsComing[]>> {
  const orders = await loadOrders(tx, { ...STILL_OPEN, OR: [{ sentAt: { not: null } }, { receipts: { some: {} } }] });
  const map = new Map<string, GoodsComing[]>();
  for (const o of orders.filter((x) => x.state === 'sent' || x.state === 'part').sort((a, b) => a.expectedOn.localeCompare(b.expectedOn) || a.number - b.number)) {
    for (const l of o.lines) {
      const count = toCome(l, o.moves);
      if (!l.stockId || !count) continue;
      // Bought by its own unit, each is one of it; what a roll or a pack holds may still be unknown.
      const each = l.content ?? (l.unit === 'roll' || l.unit === 'pack' ? null : ONE);
      map.set(l.stockId, [...(map.get(l.stockId) ?? []), { number: o.number, expectedOn: o.expectedOn, quantity: each === null ? null : each * count, count }]);
    }
  }
  return map;
}

export interface Wanting {
  good: StockGood;
  need: Need;
  /** The last time it was bought, from whom it is to be ordered; null when it never was */
  last: LastBought | null;
  /** What a roll or a pack of it holds, as far as anybody said */
  pack: number | null;
}

/** Everything that needs ordering, with where it was last bought. Null while neither the stock nor the products work: nobody can tell. */
export async function wanting(tx: TenantDb, now: Date): Promise<Wanting[] | null> {
  const { stock, retail, all } = await listsOf(tx, now);
  if (!stock && !retail) return null;
  const onTheWay = await coming(tx);
  const last = new Map<string, LastBought>();
  for (const l of await lastBought(tx)) if (!last.has(l.stockId)) last.set(l.stockId, l);
  return all.flatMap((good): Wanting[] => {
    if (!good.active) return [];
    const from = last.get(good.id) ?? null;
    const pack = from?.content ?? good.roll;
    const way = (onTheWay.get(good.id) ?? []).reduce((sum, c) => sum + (c.quantity ?? c.count * (pack ?? 0)), 0);
    const need = needOf({ free: good.free, short: good.short, min: good.min, always: good.kind === 'supply', pack }, way);
    return need ? [{ good, need, last: from, pack }] : [];
  });
}

export interface NeedRow extends Name {
  kind: StockGood['kind'];
  id: string;
  studio: StockGood['studio'];
  counted: SupplyUnit | null;
  need: Need;
  min: number | null;
  /** What it is bought by, what each holds, and how many to order; null when nobody can tell */
  unit: LineUnit;
  pack: number | null;
  count: number | null;
  /** By the last price, before VAT: the owner's alone; null when nobody knows it */
  estimate: number | null;
}

export interface NeedGroup {
  /** Who these were last bought from, or whose name the stock has for them; null for those nobody knows a supplier of */
  supplier: (Name & { id: string }) | null;
  rows: NeedRow[];
  /** With VAT, when the supplier adds it, of those whose price is known */
  estimate: number | null;
  vat: boolean;
}

const same = (a: string, b: string | null): boolean => b !== null && a.trim().toLowerCase() === b.trim().toLowerCase();

export async function needList(viewer: Viewer, now: Date = new Date()): Promise<NeedGroup[] | null> {
  assertReceives(viewer);
  return withTenant(viewer.tenantId, async (tx) => {
    await assertModule(tx, 'buy', now);
    return needGroups(tx, now, buys(viewer.role));
  });
}

/** What needs ordering, by who it is ordered from. `amounts`: with what it comes to. */
export async function needGroups(tx: TenantDb, now: Date, amounts: boolean): Promise<NeedGroup[] | null> {
  const rows = await wanting(tx, now);
  if (!rows) return null;
  const suppliers = await tx.buySupplier.findMany({ where: { active: true }, orderBy: { nameAr: 'asc' }, select: { id: true, nameAr: true, nameEn: true, vatNumber: true } });
  const groups = new Map<string | null, NeedGroup>();
  for (const { good, need, last, pack } of rows) {
    const supplier = suppliers.find((s) => s.id === last?.supplierId) ?? suppliers.find((s) => good.supplier !== null && (same(good.supplier, s.nameAr) || same(good.supplier, s.nameEn))) ?? null;
    const group = groups.get(supplier?.id ?? null) ?? { supplier: supplier && { id: supplier.id, nameAr: supplier.nameAr, nameEn: supplier.nameEn }, rows: [], estimate: null, vat: Boolean(supplier?.vatNumber) };
    const unit: LineUnit = last?.unit ?? (good.kind === 'cloth' ? 'roll' : (good.unit ?? 'piece'));
    // Without a pack, a supply is counted by its own unit: how many are needed, and what one costs when it was bought so.
    const count = need.packs ?? (need.quantity === null ? null : Math.ceil(need.quantity / ONE));
    const price = amounts && (pack !== null || last?.unit === good.unit) ? (last?.price ?? null) : null;
    group.rows.push({ kind: good.kind, id: good.id, nameAr: good.nameAr, nameEn: good.nameEn, studio: good.studio, counted: good.unit, need, min: good.min, unit, pack, count, estimate: price === null || count === null ? null : price * count });
    groups.set(supplier?.id ?? null, group);
  }
  return [...groups.values()]
    .map((g): NeedGroup => {
      const net = g.rows.reduce((sum, r) => sum + (r.estimate ?? 0), 0);
      return { ...g, estimate: net ? net + vatOn(net, g.vat ? VAT_PERCENT : 0) : null };
    })
    .sort((a, b) => Number(b.supplier !== null) - Number(a.supplier !== null) || b.rows.length - a.rows.length);
}
