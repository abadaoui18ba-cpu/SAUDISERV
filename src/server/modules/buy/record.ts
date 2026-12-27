import 'server-only';
import { riyadhDay, type Day } from '@/domain/calendar';
import { vatOn, type LineUnit, type ReturnReason, type ReturnWay } from '@/domain/modules/buy/order';
import { isShort, recordOf, type PastOrder, type SupplierRecord } from '@/domain/modules/buy/record';
import type { Viewer } from '../../permissions';
import { withTenant } from '../../tenant';
import { assertModule } from '../gate';
import { assertBuys } from './access';
import { loadOrders, type Purchase } from './load';

/*
 * The suppliers' record (decision 439): what each one's own orders say of its time and its goods, and
 * everything that went back or was kept for less.
 */

type Name = { nameAr: string; nameEn: string | null };

/** The day all of it had come for the first time, whatever went back since; null while something never came. */
function cameOn(o: Purchase): Day | null {
  let last: Date | null = null;
  for (const line of o.lines) {
    let count = 0;
    let at: Date | null = null;
    for (const m of o.moves.filter((x) => x.lineId === line.id && x.kind === 'in').sort((a, b) => a.at.getTime() - b.at.getTime())) {
      if (count < line.count) at = m.at;
      count += m.count;
    }
    if (count < line.count || !at) return null;
    if (!last || at > last) last = at;
  }
  return last && riyadhDay(last);
}

/** An order as the record reads it. */
export function pastOf(o: Purchase): PastOrder {
  const rolls = o.moves.flatMap((m) => {
    const line = o.lines.find((l) => l.id === m.lineId);
    return m.kind === 'in' && line?.kind === 'cloth' ? [{ count: m.count, short: isShort(line.content, m.content) }] : [];
  });
  return {
    sentOn: o.sentAt && riyadhDay(o.sentAt), askedOn: o.askedOn, cameOn: cameOn(o),
    rolls: rolls.reduce((sum, r) => sum + r.count, 0), shortRolls: rolls.reduce((sum, r) => sum + (r.short ? r.count : 0), 0),
    flaws: o.moves.reduce((sum, m) => (m.reason === 'colour' || m.reason === 'flaw' ? sum + Math.max(1, -m.count) : sum), 0),
  };
}

/** An order that says something of its supplier: it was sent, or its goods came. */
export const counts = (o: Purchase): boolean => o.state !== 'draft' && o.state !== 'cancelled';

export interface RecordRow extends Name {
  id: string;
  record: SupplierRecord;
}

export interface WentBack {
  id: string;
  order: number;
  supplier: Name;
  what: Name;
  way: ReturnWay;
  reason: ReturnReason;
  unit: LineUnit;
  count: number;
  roll: number | null;
  /** What it takes off what the shop owes, with VAT: what was agreed, or the part of the price that went; null for one that is exchanged, or without a price */
  worth: number | null;
  at: Date;
}

export interface RecordPage {
  suppliers: RecordRow[];
  /** The latest first */
  returns: WentBack[];
}

/** Returns shown on the page. */
const RETURNS_SHOWN = 50;

export async function recordPage(viewer: Viewer, now: Date = new Date()): Promise<RecordPage> {
  assertBuys(viewer);
  return withTenant(viewer.tenantId, async (tx) => {
    await assertModule(tx, 'buy', now);
    const orders = (await loadOrders(tx, { cancelledAt: null })).filter(counts);
    const suppliers = await tx.buySupplier.findMany({ where: { OR: [{ active: true }, { id: { in: orders.map((o) => o.supplierId) } }] }, orderBy: { nameAr: 'asc' }, select: { id: true, nameAr: true, nameEn: true } });
    const returns = orders
      .flatMap((o) =>
        o.moves.flatMap((m): WentBack[] => {
          const line = o.lines.find((l) => l.id === m.lineId);
          if (m.kind === 'in' || !line || !m.reason) return [];
          const part = m.roll !== null && m.content !== null ? m.content / (o.moves.find((x) => x.kind === 'in' && x.roll === m.roll)?.content ?? m.content) : 1;
          const net = m.kind === 'back' && line.price !== null ? Math.round(-m.count * line.price * part) : null;
          return [{
            id: m.id, order: o.number, supplier: o.supplier, what: { nameAr: line.nameAr, nameEn: line.nameEn }, way: m.kind, reason: m.reason, unit: line.unit, count: Math.max(1, -m.count), roll: m.roll,
            worth: m.kind === 'less' ? m.amount : net === null ? null : net + vatOn(net, o.vatPercent), at: m.at,
          }];
        }),
      )
      .sort((a, b) => b.at.getTime() - a.at.getTime())
      .slice(0, RETURNS_SHOWN);
    return {
      suppliers: suppliers
        .map((s): RecordRow => ({ ...s, record: recordOf(orders.filter((o) => o.supplierId === s.id).map(pastOf), riyadhDay(now)) }))
        .sort((a, b) => b.record.judged - a.record.judged),
      returns,
    };
  });
}
