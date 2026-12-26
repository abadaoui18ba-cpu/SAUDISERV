import 'server-only';
import { quantityInput, metresInput, type SupplyUnit } from '@/domain/amounts';
import { addDays, riyadhDay, type Day } from '@/domain/calendar';
import { priceInput } from '@/domain/catalog';
import { EXPECTED_DAYS, EXPECTED_MAX_DAYS, type LineKind, type LineUnit } from '@/domain/modules/buy/order';
import { recordOf, usualDays } from '@/domain/modules/buy/record';
import type { Viewer } from '../../permissions';
import { withTenant } from '../../tenant';
import { assertModule } from '../gate';
import type { StockGood } from '../registry';
import { assertBuys } from './access';
import { listsOf } from './lists';
import { loadOrder, loadOrders } from './load';
import { needGroups } from './need';
import type { LineInput } from './orders';
import { lastBought } from './prices';
import { counts, pastOf } from './record';

/*
 * What the form of a purchase order starts with: the suppliers with the days each usually takes, what can be
 * ordered with what each asked for it last, and the lines that somebody came for: what needs ordering, one
 * cloth, or the order that is changed.
 */

type Name = { nameAr: string; nameEn: string | null };

export interface GoodChoice extends Name {
  /** As the form sends it: "cloth:", "supply:" or "goods:" with its id */
  key: string;
  kind: LineKind;
  studio: StockGood['studio'];
  /** What a supply or a product is counted in */
  counted: SupplyUnit | null;
  /** A roll's usual length, as typed in metres */
  roll: string;
}

/** What a supplier asked for a thing the last time, as the form types it. */
export interface LastAsked {
  unit: LineUnit;
  content: string;
  price: string;
}

export interface OrderForm {
  number: number | null;
  /** It was sent to the supplier already: once changed, it has to be told again */
  sent: boolean;
  suppliers: (Name & { id: string; sells: string | null; vat: boolean; creditDays: number; /** Days a new order is expected in */ days: number })[];
  branches: (Name & { id: string })[];
  goods: GoodChoice[];
  /** By the supplier's id, then by the good's key */
  last: Record<string, Record<string, LastAsked>>;
  supplierId: string;
  branchId: string;
  /** Empty: as many days as the supplier takes */
  expectedOn: string;
  note: string;
  lines: LineInput[];
  stock: boolean;
  retail: boolean;
  today: Day;
  latest: Day;
}

const keyOf = (kind: string, id: string): string => `${kind}:${id}`;
const contentText = (kind: LineKind, content: number | null): string => (content === null ? '' : kind === 'cloth' ? metresInput(content) : quantityInput(content));

/** `of.number`: the order that is changed. `of.need`: everything of the supplier that needs ordering; `of.good`: one cloth or supply, by its key. */
export async function orderForm(viewer: Viewer, of: { number?: number; supplierId?: string; need?: boolean; good?: string }, now: Date = new Date()): Promise<OrderForm | null> {
  assertBuys(viewer);
  const today = riyadhDay(now);
  return withTenant(viewer.tenantId, async (tx) => {
    await assertModule(tx, 'buy', now);
    const order = of.number === undefined ? null : await loadOrder(tx, of.number);
    if (of.number !== undefined && (!order || order.receipts.length || order.state === 'done' || order.state === 'cancelled')) return null;
    const suppliers = await tx.buySupplier.findMany({
      where: { OR: [{ active: true }, ...(order ? [{ id: order.supplierId }] : [])] }, orderBy: { nameAr: 'asc' }, select: { id: true, nameAr: true, nameEn: true, sells: true, vatNumber: true, creditDays: true },
    });
    const branches = await tx.branch.findMany({ where: { OR: [{ active: true }, ...(order ? [{ id: order.branchId }] : [])] }, orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }], select: { id: true, nameAr: true, nameEn: true, kind: true } });
    const past = (await loadOrders(tx, { cancelledAt: null, sentAt: { not: null } })).filter(counts);
    const { stock, retail, all } = await listsOf(tx, now);
    const goods = all.filter((g) => g.active || order?.lines.some((l) => l.stockId === g.id)).map((g): GoodChoice => ({
      key: keyOf(g.kind, g.id), kind: g.kind, nameAr: g.nameAr, nameEn: g.nameEn, studio: g.studio, counted: g.unit, roll: g.roll === null ? '' : metresInput(g.roll),
    }));
    // While its section is off, what an order has of it stays what the order calls it.
    for (const l of order?.lines ?? []) if (l.stockId && !goods.some((g) => g.key === keyOf(l.kind, l.stockId ?? ''))) goods.push({ key: keyOf(l.kind, l.stockId), kind: l.kind, nameAr: l.nameAr, nameEn: l.nameEn, studio: null, counted: null, roll: '' });
    const last: OrderForm['last'] = {};
    for (const l of await lastBought(tx)) {
      const good = goods.find((g) => g.key.endsWith(`:${l.stockId}`));
      if (good) (last[l.supplierId] ??= {})[good.key] = { unit: l.unit, content: contentText(good.kind, l.content), price: l.price === null ? '' : priceInput(l.price) };
    }
    let lines: LineInput[] = [];
    let supplierId = order?.supplierId ?? (suppliers.some((s) => s.id === of.supplierId) ? (of.supplierId ?? '') : '');
    if (order) lines = order.lines.map((l) => ({ good: l.stockId ? keyOf(l.kind, l.stockId) : 'other', name: l.stockId ? '' : l.nameAr, unit: l.unit, count: String(l.count), content: contentText(l.kind, l.content), price: l.price === null ? '' : priceInput(l.price) }));
    else if (of.need || of.good) {
      const groups = (await needGroups(tx, now, false)) ?? [];
      const row = (kind: string, id: string, count: number | null): LineInput => {
        const key = keyOf(kind, id);
        const asked = last[supplierId]?.[key];
        const good = goods.find((g) => g.key === key);
        return { good: key, name: '', unit: asked?.unit ?? (kind === 'cloth' ? 'roll' : (good?.counted ?? 'piece')), count: count === null ? '' : String(count), content: asked?.content || (kind === 'cloth' ? (good?.roll ?? '') : ''), price: asked?.price ?? '' };
      };
      const wanted = groups.find((g) => (of.good ? g.rows.some((r) => keyOf(r.kind, r.id) === of.good) : (g.supplier?.id ?? '') === supplierId));
      if (of.good && !supplierId) supplierId = wanted?.supplier?.id ?? Object.keys(last).find((id) => of.good && last[id]?.[of.good] && suppliers.some((s) => s.id === id)) ?? '';
      if (of.good) {
        const good = goods.find((g) => g.key === of.good);
        const need = wanted?.rows.find((r) => keyOf(r.kind, r.id) === of.good);
        if (good) lines = [row(good.kind, good.key.slice(good.kind.length + 1), need?.count ?? null)];
      } else lines = (wanted?.rows ?? []).map((r) => row(r.kind, r.id, r.count));
    }
    // Where the last order went; for the first, where the cloth is cut. What is only for sale goes to where the last of it went, or to a showroom.
    const forSale = lines.length > 0 && lines.every((l) => l.good.startsWith('goods:'));
    const went = forSale ? past.find((o) => o.lines.some((l) => l.kind === 'goods')) : past[0];
    const usual = branches.find((b) => b.id === went?.branchId) ?? branches.find((b) => b.kind === (forSale ? 'showroom' : 'workshop'));
    return {
      number: order?.number ?? null, sent: order?.state === 'sent',
      suppliers: suppliers.map((s) => ({
        id: s.id, nameAr: s.nameAr, nameEn: s.nameEn, sells: s.sells, vat: s.vatNumber !== null, creditDays: s.creditDays, days: usualDays(recordOf(past.filter((o) => o.supplierId === s.id).map(pastOf), today)) ?? EXPECTED_DAYS,
      })),
      branches: branches.map(({ kind: _, ...branch }) => branch), goods, last, supplierId, branchId: order?.branchId ?? (usual ?? branches[0])?.id ?? '', expectedOn: order && order.expectedOn >= today ? order.expectedOn : '', note: order?.note ?? '', lines, stock: stock !== null, retail: retail !== null, today, latest: addDays(today, EXPECTED_MAX_DAYS),
    };
  });
}
