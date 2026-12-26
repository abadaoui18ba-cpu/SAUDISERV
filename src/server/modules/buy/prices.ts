import 'server-only';
import { costOf, type LineUnit } from '@/domain/modules/buy/order';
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

/** A purchase order's prices, its VAT, or what was agreed for a roll changed after its goods came: what the rolls cost follows in the stock. */
export async function reprice(tx: TenantDb, before: Priced, after: Priced): Promise<void> {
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

/** What a supplier last asked for a thing of the stock, and how it sold it. */
export interface LastBought {
  supplierId: string;
  stockId: string;
  unit: LineUnit;
  content: number | null;
  price: number | null;
}

/** The last time each cloth and each supply was bought from each supplier, the latest first; one with a price before one without. */
export async function lastBought(tx: TenantDb): Promise<LastBought[]> {
  return tx.$queryRaw<LastBought[]>`
    SELECT "supplierId", "stockId", unit, content, price FROM (
      SELECT DISTINCT ON (o.supplier_id, l.stock_id) o.supplier_id AS "supplierId", l.stock_id AS "stockId", l.unit, l.content, l.price, o.number
        FROM buy_lines l JOIN buy_orders o ON o.tenant_id = l.tenant_id AND o.id = l.order_id
       WHERE l.stock_id IS NOT NULL AND o.cancelled_at IS NULL
       ORDER BY o.supplier_id, l.stock_id, (l.price IS NULL), o.number DESC
    ) last ORDER BY number DESC`;
}
