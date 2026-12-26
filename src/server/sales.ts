import 'server-only';
import { randomInt } from 'node:crypto';
import { Prisma } from '@/generated/prisma/client';
import { riyadhDay } from '@/domain/calendar';
import type { DiscountName } from '@/domain/offer';
import { COUNTER_GARMENT, pickupCode, QUANTITY_MAX, type PaymentMethod } from '@/domain/order';
import type { ItemSnapshot } from '@/domain/order-item';
import { audit } from './audit';
import { nextNumber } from './counters';
import { creditInvoiceTx, issueInvoiceTx } from './invoices';
import { lockOrder } from './locks';
import { stopOrderMessages } from './messages';
import { emit } from './modules/events';
import type { Viewer } from './permissions';
import type { TenantDb } from './tenant';

/**
 * Sales at the counter (decisions 491 to 495). One is an order that is handed over as it is taken and paid
 * whole, so it has its number, its receipt, its tax invoice and its place in the drawer and the accounts like
 * the others; `orders.counter` keeps it out of what is about making. What is sold, at which price, and what
 * there is of it is the products section's, which calls these two in its own transaction, once it has checked
 * who asks and what.
 */

/** A line of a sale: so many of one thing, at a price for each with VAT, less its share of what was taken off. */
export interface SoldLine {
  nameAr: string;
  nameEn: string | null;
  quantity: number;
  unitPrice: number;
  discount: number;
}

export interface Sale {
  branchId: string;
  /** Null for the shop's cash customer, who gave no name */
  buyer: { customerId: string; profileId: string } | null;
  lines: readonly SoldLine[];
  /** What the amount taken off is called; null when nothing was */
  discountName: DiscountName | null;
  /** What was paid, in each way: all of it */
  paid: readonly { method: PaymentMethod; amount: number }[];
  /** The order of theirs it was sold with, and the sale it is made in place of */
  withOrderId?: string | null;
  insteadOfId?: string | null;
}

const CASH_CUSTOMER = 'عميل نقدي';

/** The shop's cash customer (decision 493), made with its first such sale. */
async function cashCustomer(tx: TenantDb, branchId: string, now: Date): Promise<{ customerId: string; profileId: string }> {
  const find = () => tx.customer.findFirst({ where: { walkIn: true }, select: { id: true, profiles: { take: 1, select: { id: true } } } });
  let found = await find();
  if (!found) {
    // Two first sales at once: the second waits for the first, then finds its row.
    const made = await tx.customer.createMany({ data: [{ name: CASH_CUSTOMER, nameKey: '', homeBranchId: branchId, channel: 'receipt', walkIn: true, deletedAt: now }], skipDuplicates: true });
    found = await find();
    if (found && made.count) await tx.customerProfile.create({ data: { customerId: found.id, name: CASH_CUSTOMER, relation: 'self' } });
    found = await find();
  }
  const profile = found?.profiles[0];
  if (!found || !profile) throw new Error('The shop has no cash customer');
  return { customerId: found.id, profileId: profile.id };
}

/** What an order's line needs in the shop's list of garments, for something nobody makes: never offered, never listed. */
async function counterGarment(tx: TenantDb): Promise<string> {
  const find = () => tx.garmentType.findFirst({ where: { code: COUNTER_GARMENT }, select: { id: true } });
  const found = await find();
  if (found) return found.id;
  await tx.garmentType.createMany({ data: [{ code: COUNTER_GARMENT, kind: 'other', nameAr: 'منتج', nameEn: 'Product', basePrice: 0, workDays: 0, active: false }], skipDuplicates: true });
  const made = await find();
  if (!made) throw new Error('The shop has no garment for its sales');
  return made.id;
}

/** Records a sale, with its money and its tax invoice where the shop owes one. The ids of its lines are in the order they were given. */
export async function sellTx(tx: TenantDb, viewer: Viewer, sale: Sale, now: Date): Promise<{ id: string; number: number; total: number; itemIds: string[] }> {
  const totals = sale.lines.map((l) => l.unitPrice * l.quantity - l.discount);
  const total = totals.reduce((sum, t) => sum + t, 0), paid = sale.paid.reduce((sum, p) => sum + p.amount, 0);
  if (!sale.lines.length || total <= 0 || totals.some((t) => t < 0) || sale.lines.some((l) => l.quantity > QUANTITY_MAX)) throw new Error('A sale has lines that come to something');
  if (paid !== total || sale.paid.some((p) => p.amount <= 0)) throw new Error('A sale is paid whole');
  if (sale.lines.some((l) => l.discount > 0) && !sale.discountName) throw new Error('What is taken off a sale has a name');

  const { customerId, profileId } = sale.buyer ?? (await cashCustomer(tx, sale.branchId, now));
  const garmentTypeId = await counterGarment(tx);
  const number = await nextNumber(tx, 'order');
  const order = await tx.order.create({
    data: {
      number, customerId, profileId, branchId: sale.branchId, type: 'new', stage: 'done', promisedOn: new Date(`${riyadhDay(now)}T00:00:00.000Z`), total, pickupCode: pickupCode(randomInt),
      counter: true, withOrderId: sale.withOrderId ?? null, insteadOfId: sale.insteadOfId ?? null, deliveredAt: now, createdById: viewer.staffId, createdAt: now,
    },
    select: { id: true },
  });
  const itemIds: string[] = [];
  for (const [i, l] of sale.lines.entries()) {
    const snapshot: ItemSnapshot = { kind: 'garment', garment: { code: COUNTER_GARMENT, kind: 'other', nameAr: l.nameAr, nameEn: l.nameEn }, basePrice: l.unitPrice, addOns: [], measurements: null };
    const item = await tx.orderItem.create({
      data: {
        orderId: order.id, position: i + 1, garmentTypeId, quantity: l.quantity, unitPrice: l.unitPrice, discount: l.discount, total: totals[i] ?? 0, stage: 'done', needsEmbroidery: false,
        discountName: l.discount > 0 && sale.discountName ? { ...sale.discountName } : Prisma.DbNull, snapshot: snapshot as unknown as Prisma.InputJsonValue,
      },
      select: { id: true },
    });
    itemIds.push(item.id);
  }
  await tx.orderEvent.create({ data: { orderId: order.id, at: now, kind: 'created', staffId: viewer.staffId } });
  await emit(tx, 'order.taken', order.id, now);
  for (const { method, amount } of sale.paid) {
    const payment = await tx.payment.create({ data: { orderId: order.id, branchId: sale.branchId, at: now, kind: 'payment', method, amount, staffId: viewer.staffId }, select: { id: true } });
    await emit(tx, 'payment.recorded', payment.id, now);
    await tx.orderEvent.create({ data: { orderId: order.id, at: now, kind: 'paid', staffId: viewer.staffId, data: { amount, method } } });
  }
  await emit(tx, 'order.handed_over', order.id, now);
  await audit(tx, { actorId: viewer.staffId, action: 'order.sold', entity: 'order', entityId: order.id, after: { number, total, lines: sale.lines.length, methods: sale.paid.map((p) => p.method) } });
  // As with any order: none where the shop owes none, or has yet to give what an invoice needs, which the sale's page then says.
  await issueInvoiceTx(tx, order.id, viewer.staffId, now);
  if (sale.buyer) await tx.customer.update({ where: { id: customerId }, data: { updatedAt: now } });
  return { id: order.id, number, total, itemIds };
}

/**
 * Takes a whole sale back (decision 495): what was paid leaves again as `refunds` say, in all what the sale has,
 * its invoice is cancelled with a credit note, and it stays, marked as taken back. The caller holds its row.
 */
export async function takeBackTx(tx: TenantDb, viewer: Viewer, orderId: string, back: { reason: string; refunds: readonly { method: PaymentMethod; amount: number }[]; /** The showroom it came back to: its drawer gives the money */ branchId: string }, now: Date): Promise<{ creditNote: number | null }> {
  await lockOrder(tx, orderId);
  const o = await tx.order.findUniqueOrThrow({ where: { id: orderId }, select: { id: true, number: true, counter: true, cancelledAt: true, total: true, payments: { select: { amount: true } } } });
  if (!o.counter || o.cancelledAt) throw new Error('Only a sale that stands is taken back');
  const paid = o.payments.reduce((sum, p) => sum + p.amount, 0);
  if (back.refunds.reduce((sum, r) => sum + r.amount, 0) !== paid || back.refunds.some((r) => r.amount <= 0)) throw new Error('A sale is given back whole');
  for (const { method, amount } of back.refunds) {
    const refund = await tx.payment.create({ data: { orderId: o.id, branchId: back.branchId, at: now, kind: 'refund', method, amount: -amount, staffId: viewer.staffId }, select: { id: true } });
    await emit(tx, 'payment.recorded', refund.id, now);
    await tx.orderEvent.create({ data: { orderId: o.id, at: now, kind: 'refunded', staffId: viewer.staffId, data: { amount, method } } });
  }
  const credit = await creditInvoiceTx(tx, o.id, back.reason, viewer.staffId, now);
  await tx.order.update({ where: { id: o.id }, data: { cancelledAt: now, cancelReason: back.reason, deliveredAt: null } });
  await stopOrderMessages(tx, o.id, null);
  await tx.orderEvent.create({ data: { orderId: o.id, at: now, kind: 'cancelled', staffId: viewer.staffId, note: back.reason } });
  await emit(tx, 'order.cancelled', o.id, now);
  await audit(tx, { actorId: viewer.staffId, action: 'order.taken_back', entity: 'order', entityId: o.id, after: { number: o.number, total: o.total, reason: back.reason } });
  return { creditNote: credit?.number ?? null };
}
