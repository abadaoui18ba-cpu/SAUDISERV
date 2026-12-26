import 'server-only';
import { addDays, firstOf, isMonth, lastOf, monthAfter, monthOf, riyadhDay, riyadhMoment, type Day, type Month } from '@/domain/calendar';
import { owesInvoice } from '@/domain/invoice';
import { share } from '@/domain/modules/books/month';
import { vatIncluded } from '@/domain/order';
import { readAmount } from '@/domain/payout';
import { vatStatus } from '@/domain/shop';
import { audit } from '../../audit';
import type { Viewer } from '../../permissions';
import { withTenant, type TenantDb } from '../../tenant';
import { assertModule, portOf } from '../gate';
import { assertRunsBooks } from './access';
import { withBooks } from './open';
import { waysOf } from './shop';

/** What each order that was handed over earned, before rent and what else comes whatever is made (decision 466). What the products earned is in their own section. */

export interface OrderMargin {
  id: string;
  number: number;
  customer: string;
  pieces: number;
  deliveredOn: Day;
  /** Its price before VAT */
  net: number;
  /** What its cloth cost; `own`: the customer brought it. Null while nobody knows it */
  cloth: number | null;
  own: boolean;
  /** What was paid by the piece to make it; null while nobody knows it */
  work: number | null;
  /** Null when its cloth or its work isn't known */
  margin: number | null;
  share: number | null;
}

/** What a thobe costs where no section knows it, as the owner typed it. */
export interface Figures {
  cloth: number | null;
  work: number | null;
}

export interface OrdersView {
  month: Month;
  before: Month | null;
  after: Month | null;
  /** The least earned first; those that can't be worked out last */
  orders: OrderMargin[];
  sum: { net: number; margin: number; share: number | null; known: number };
  /** Which figures the owner is asked for: no section knows them */
  asks: { cloth: boolean; work: boolean };
  figures: Figures;
}

export async function figuresNow(tx: TenantDb): Promise<Figures> {
  return (await tx.booksFigures.findFirst({ select: { cloth: true, work: true } })) ?? { cloth: null, work: null };
}

export async function ordersView(viewer: Viewer, asked: string | null, now: Date = new Date()): Promise<OrdersView> {
  return withBooks(viewer, now, async (tx, today) => {
    const current = monthOf(today), oldest = monthAfter(current, -24), month = asked && isMonth(asked) && asked <= current && asked >= oldest ? asked : current;
    const ways = await waysOf(tx, now), figures = await figuresNow(tx), shop = await tx.tenant.findFirstOrThrow({ select: { vatNumber: true, noVat: true, invoicesFrom: true } }), vat = vatStatus(shop);
    const rows = await tx.order.findMany({
      where: { deliveredAt: { gte: riyadhMoment(firstOf(month)), lt: riyadhMoment(addDays(lastOf(month), 1)) }, cancelledAt: null, counter: false, total: { gt: 0 } }, orderBy: { deliveredAt: 'desc' },
      select: { id: true, number: true, total: true, createdAt: true, deliveredAt: true, customer: { select: { name: true } }, items: { select: { id: true, quantity: true, garmentType: { select: { kind: true } } } }, invoices: { select: { type: true, net: true } } },
    });
    const ids = rows.flatMap((o) => o.items.map((i) => i.id)), stock = await portOf(tx, 'stock', now), team = await portOf(tx, 'team', now);
    const cost = await stock?.costOf?.(tx, ids), said = await stock?.clothOf?.(tx, ids), work = await team?.workOf?.(tx, ids);
    const orders = rows.map((o): OrderMargin => {
      const pieces = o.items.reduce((s, i) => s + i.quantity, 0);
      // One that waits for its invoice has its VAT in its price already; one from before the shop was registered has none.
      const waits = vat === 'registered' && owesInvoice({ total: o.total, cancelled: false, takenAt: o.createdAt }, { vat, invoicesFrom: shop.invoicesFrom });
      const net = o.invoices.length ? o.invoices.reduce((s, i) => s + (i.type === 'credit_note' ? -i.net : i.net), 0) : waits ? o.total - vatIncluded(o.total) : o.total;
      // Their own cloth cost the shop nothing, and an alteration takes none; cloth that nobody named, or whose price nobody typed, isn't known.
      const states = o.items.map((i) => said?.get(i.id)?.state), own = ways.stock && states.length > 0 && states.every((s) => s === 'own');
      const cut = o.items.map((i, at) => (states[at] === 'own' || states[at] === 'none' || i.garmentType.kind === 'alteration' ? 0 : cost?.get(i.id)?.unpricedCm === 0 ? (cost.get(i.id)?.cost ?? null) : null));
      const cloth = ways.stock ? (cut.some((c) => c === null) ? null : cut.reduce<number>((s, c) => s + (c ?? 0), 0)) : figures.cloth === null ? null : figures.cloth * pieces;
      const made = ways.team ? o.items.reduce((s, i) => s + (work?.get(i.id) ?? 0), 0) : figures.work === null ? null : figures.work * pieces;
      const margin = cloth === null || made === null ? null : net - cloth - made;
      return { id: o.id, number: o.number, customer: o.customer.name, pieces, deliveredOn: riyadhDay(o.deliveredAt ?? now), net, cloth, own, work: made, margin, share: margin === null ? null : share(margin, net) };
    });
    const known = orders.filter((o) => o.margin !== null), net = known.reduce((s, o) => s + o.net, 0), margin = known.reduce((s, o) => s + (o.margin ?? 0), 0);
    return {
      month, before: month > oldest ? monthAfter(month, -1) : null, after: month < current ? monthAfter(month) : null,
      orders: [...known.sort((a, b) => (a.share ?? 0) - (b.share ?? 0)), ...orders.filter((o) => o.margin === null)],
      sum: { net, margin, share: share(margin, net), known: known.length }, asks: { cloth: !ways.stock, work: !ways.team }, figures,
    };
  });
}

export type FiguresResult = { ok: true } | { ok: false; problems: Partial<Record<'cloth' | 'work', 'invalid'>> };

/** What the owner says the cloth, and the making, of a thobe cost them. Left empty, it isn't known. */
export async function saveFigures(viewer: Viewer, input: { cloth: string; work: string }, now: Date = new Date()): Promise<FiguresResult> {
  assertRunsBooks(viewer);
  const cloth = input.cloth.trim() ? readAmount(input.cloth, 1_000_000) : null, work = input.work.trim() ? readAmount(input.work, 1_000_000) : null;
  const problems = { ...(cloth?.problem && { cloth: 'invalid' as const }), ...(work?.problem && { work: 'invalid' as const }) };
  if (Object.keys(problems).length) return { ok: false, problems };
  return withTenant(viewer.tenantId, async (tx): Promise<FiguresResult> => {
    await assertModule(tx, 'books', now);
    const data = { cloth: cloth?.amount ?? null, work: work?.amount ?? null };
    await tx.booksFigures.upsert({ where: { tenantId: viewer.tenantId }, create: data, update: data });
    await audit(tx, { actorId: viewer.staffId, action: 'books.figures', entity: 'tenant', entityId: viewer.tenantId, after: data });
    return { ok: true };
  });
}
