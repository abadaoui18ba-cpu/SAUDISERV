import 'server-only';
import { daysBetween, riyadhDay, type Day } from '@/domain/calendar';
import { reminderText } from '@/domain/modules/books/owed';
import { handUrl } from '@/domain/messages';
import { orderNumber } from '@/domain/order';
import { formatMoney } from '@/i18n/format';
import { audit } from '../../audit';
import { isUuid } from '../../ids';
import type { Viewer } from '../../permissions';
import { withTenant, type TenantDb } from '../../tenant';
import { assertModule } from '../gate';
import { assertRunsBooks } from './access';
import { withBooks } from './open';

/** What customers owe on orders they have (decision 464), and the reminders somebody sent them from the shop's own WhatsApp. */

export interface OwedOrder {
  id: string;
  number: number;
  customerId: string;
  customer: string;
  /** The shop's cash customer, who gave no name */
  walkIn: boolean;
  company: boolean;
  mobile: string | null;
  language: 'ar' | 'en';
  deliveredOn: Day;
  days: number;
  total: number;
  balance: number;
}

/** Orders handed over with something still to pay, the longest first. */
export async function owedOrders(tx: TenantDb, today: Day): Promise<OwedOrder[]> {
  const rows = await tx.$queryRaw<{ id: string; number: number; customer_id: string; name: string; walk_in: boolean; company: boolean; mobile: string | null; language: 'ar' | 'en'; delivered_at: Date; total: number; paid: number }[]>`
    SELECT o.id, o.number, o.customer_id, c.name, c.walk_in, c.is_company AS company, c.mobile, c.language::text AS language, o.delivered_at, o.total, COALESCE(p.paid, 0)::float8 AS paid
    FROM orders o JOIN customers c ON c.tenant_id = o.tenant_id AND c.id = o.customer_id
    LEFT JOIN LATERAL (SELECT SUM(amount) AS paid FROM payments WHERE tenant_id = o.tenant_id AND order_id = o.id) p ON true
    WHERE o.delivered_at IS NOT NULL AND o.cancelled_at IS NULL AND o.total > COALESCE(p.paid, 0) ORDER BY o.delivered_at`;
  return rows.map((r) => {
    const deliveredOn = riyadhDay(r.delivered_at);
    return { id: r.id, number: r.number, customerId: r.customer_id, customer: r.name, walkIn: r.walk_in, company: r.company, mobile: r.mobile, language: r.language, deliveredOn, days: daysBetween(deliveredOn, today), total: r.total, balance: r.total - r.paid };
  });
}

export interface OwedView {
  today: Day;
  orders: (OwedOrder & { reminded: { at: Date; times: number } | null; /** The words of a reminder, and WhatsApp open with them; null without a number */ text: string; url: string | null })[];
}

export async function owedView(viewer: Viewer, now: Date = new Date()): Promise<OwedView> {
  return withBooks(viewer, now, async (tx, today) => {
    const orders = await owedOrders(tx, today), shop = await tx.tenant.findFirstOrThrow({ select: { nameAr: true, nameEn: true } });
    const reminded = new Map((await tx.booksReminder.groupBy({ by: ['orderId'], where: { orderId: { in: orders.map((o) => o.id) } }, _max: { at: true }, _count: { _all: true } })).map((r) => [r.orderId, { at: r._max.at ?? now, times: r._count._all }]));
    return {
      today,
      orders: orders.map((o) => {
        const text = reminderText({ language: o.language, name: o.customer, number: orderNumber(o.number), shop: (o.language === 'en' && shop.nameEn) || shop.nameAr, amount: formatMoney(o.balance, o.language) });
        return { ...o, reminded: reminded.get(o.id) ?? null, text, url: o.mobile ? handUrl('whatsapp', o.mobile, text) : null };
      }),
    };
  });
}

/** Somebody sent the reminder: it says when, so nobody is asked twice the same day. */
export async function noteReminder(viewer: Viewer, orderId: string, now: Date = new Date()): Promise<boolean> {
  assertRunsBooks(viewer);
  if (!isUuid(orderId)) return false;
  return withTenant(viewer.tenantId, async (tx) => {
    await assertModule(tx, 'books', now);
    const order = (await owedOrders(tx, riyadhDay(now))).find((o) => o.id === orderId);
    if (!order) return false;
    const last = await tx.booksReminder.findFirst({ where: { orderId }, orderBy: { at: 'desc' }, select: { at: true } });
    // Pressed twice, it was sent once.
    if (last && now.getTime() - last.at.getTime() < 60_000) return true;
    await tx.booksReminder.create({ data: { orderId, staffId: viewer.staffId, at: now } });
    await audit(tx, { actorId: viewer.staffId, action: 'books.reminded', entity: 'order', entityId: orderId, after: { number: order.number, amount: order.balance } });
    return true;
  });
}
