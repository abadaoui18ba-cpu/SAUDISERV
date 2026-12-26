import 'server-only';
import { costOf, lessOf, ONE, type LineUnit } from '@/domain/modules/buy/order';
import { vatStatus } from '@/domain/shop';
import type { TenantDb } from '../../tenant';
import { portOf } from '../gate';
import type { Purchase } from './load';

/** Whether the shop takes the VAT it pays off its own: only one that is registered does. For the others it is part of what a thing costs. */
export async function takesVatOff(tx: TenantDb): Promise<boolean> {
  return vatStatus(await tx.tenant.findFirstOrThrow({ select: { vatNumber: true, noVat: true } })) === 'registered';
}

type Priced = Pick<Purchase, 'lines' | 'moves' | 'vatPercent'>;

/** What each roll of an order cost the shop, by its number: its line's price, less what was agreed for it. */
function costs(o: Priced, off: boolean): Map<number, number | null> {
  const less = new Map<number, number>();
  for (const m of o.moves) if (m.kind === 'less' && m.roll !== null) less.set(m.roll, (less.get(m.roll) ?? 0) + (m.amount ?? 0));
  return new Map(o.moves.flatMap((m) => (m.kind === 'in' && m.roll !== null ? [[m.roll, costOf(o.lines.find((l) => l.id === m.lineId)?.price ?? null, o.vatPercent, off, less.get(m.roll))] as const] : [])));
}

/**
 * What one piece or metre of a product cost, of those that came with one delivery and stayed: the line's price for one, less
 * its share of each reduction, which was agreed for those that the shop still had of them then. Null while nobody knows it.
 */
export function eachOf(o: Priced, came: Pick<Purchase['moves'][number], 'lineId' | 'receiptId' | 'count' | 'content'>, off: boolean): number | null {
  const line = o.lines.find((l) => l.id === came.lineId), content = came.content ?? 0;
  if (!line || line.price === null || content <= 0 || came.count <= 0) return null;
  let one = (costOf(line.price * came.count, o.vatPercent, off) ?? 0) / came.count, kept = came.count;
  // In the order they happened.
  for (const m of o.moves) {
    if (m.lineId !== came.lineId || m.receiptId !== came.receiptId || m.kind === 'in') continue;
    if (m.kind === 'less') one -= kept > 0 ? lessOf(m.amount ?? 0, o.vatPercent, off) / kept : 0;
    else kept += m.count;
  }
  return Math.max(0, Math.round((one * ONE) / content));
}

/** A purchase order's prices, its VAT, or what was agreed for some of it changed after its goods came: what they cost follows in the stock and on the shelf. */
export async function reprice(tx: TenantDb, before: Priced, after: Priced): Promise<void> {
  const products = after.moves.flatMap((m) => (m.kind === 'in' && m.shelfMove ? [{ ...m, shelfMove: m.shelfMove }] : []));
  if (products.length) {
    const off = await takesVatOff(tx);
    await (await portOf(tx, 'retail'))?.priceShelf?.(tx, products.map((m) => ({ move: m.shelfMove, each: eachOf(after, m, off) })));
  }
  if (!before.moves.some((m) => m.roll !== null)) return;
  const stock = await portOf(tx, 'stock');
  if (!stock?.priceRolls) return;
  const off = await takesVatOff(tx);
  const was = costs(before, off);
  const groups = new Map<string, { from: number | null; to: number | null; rolls: number[] }>();
  for (const [roll, to] of costs(after, off)) {
    const from = was.get(roll) ?? null;
    if (from === to) continue;
    const group = groups.get(`${from} ${to}`) ?? { from, to, rolls: [] };
    group.rolls.push(roll);
    groups.set(`${from} ${to}`, group);
  }
  for (const { rolls, from, to } of groups.values()) await stock.priceRolls(tx, rolls, from, to);
}

/** What a supplier last asked for something the shop keeps count of, and how it sold it. */
export interface LastBought {
  supplierId: string;
  /** The cloth, the supply or the product's size */
  stockId: string;
  unit: LineUnit;
  content: number | null;
  price: number | null;
}

/** The last time each of them was bought from each supplier, the latest first; one with a price before one without. */
export async function lastBought(tx: TenantDb): Promise<LastBought[]> {
  return tx.$queryRaw<LastBought[]>`
    SELECT "supplierId", "stockId", unit, content, price FROM (
      SELECT DISTINCT ON (o.supplier_id, COALESCE(l.stock_id, l.goods_id)) o.supplier_id AS "supplierId", COALESCE(l.stock_id, l.goods_id) AS "stockId", l.unit, l.content, l.price, o.number
        FROM buy_lines l JOIN buy_orders o ON o.tenant_id = l.tenant_id AND o.id = l.order_id
       WHERE COALESCE(l.stock_id, l.goods_id) IS NOT NULL AND o.cancelled_at IS NULL
       ORDER BY o.supplier_id, COALESCE(l.stock_id, l.goods_id), (l.price IS NULL), o.number DESC
    ) last ORDER BY number DESC`;
}
