/**
 * The dashboard from the shop's own data (M9), through the real service as the app's database
 * role: the day's figures, sales as invoices less credit notes in Riyadh weeks, designs waiting
 * for the customer or for measurements, failed messages, today's fittings and the Ramadan dates;
 * each part for the roles that open it, and nothing from another shop.
 */
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { addDays, daysBetween, riyadhDay, riyadhMoment, type Day } from '@/domain/calendar';
import { weekStart } from '@/domain/dashboard';
import type { Stage } from '@/domain/order';
import type { Role } from '@/domain/roles';
import { nextNumber } from '@/server/counters';
import { getDashboard } from '@/server/dashboard';
import { withTenant } from '@/server/tenant';
import { PermissionError, type Viewer } from '@/server/viewer';
import { asOwner, createShop, dropShops, TEST_SPEC, type TestShop } from './helpers';

let shop: TestShop;
let other: TestShop;
let owner: Viewer;
let reception: Viewer;
let otherOwner: Viewer;

const now = new Date();
const today = riyadhDay(now);
const dayDate = (day: Day) => new Date(`${day}T00:00:00Z`);

async function viewerAs(s: TestShop, role: Role): Promise<Viewer> {
  const staff = await withTenant(s.tenantId, (tx) => tx.staff.create({ data: { branchId: s.branchId, nameAr: `موظف ${role}`, role } }));
  return {
    userId: randomUUID(),
    sessionId: 'test',
    mobile: '+966500000000',
    email: null,
    tenantId: s.tenantId,
    staffId: staff.id,
    role,
    branchId: s.branchId,
    nameAr: staff.nameAr,
    nameEn: null,
    shopNameAr: 'محل',
    shopNameEn: null,
    isDemo: false,
  };
}

/** An order of the shop's customer with one piece at a stage, promised on a day, with a deposit. */
async function addOrder(s: TestShop, o: { promisedOn: Day; stage: Stage; quantity?: number; total?: number; paid?: number }): Promise<{ id: string; number: number }> {
  return withTenant(s.tenantId, async (tx) => {
    const quantity = o.quantity ?? 1;
    const unitPrice = o.total ?? 28_000;
    const total = unitPrice * quantity;
    const order = await tx.order.create({
      data: {
        number: await nextNumber(tx, 'order'),
        customerId: s.customerId,
        profileId: s.profileId,
        branchId: s.branchId,
        type: 'new',
        promisedOn: dayDate(o.promisedOn),
        stage: o.stage,
        total,
        pickupCode: '1234',
        createdById: s.staffId,
      },
    });
    await tx.orderItem.create({
      data: {
        orderId: order.id,
        position: 1,
        garmentTypeId: s.garmentId,
        quantity,
        unitPrice,
        total,
        needsEmbroidery: false,
        snapshot: { kind: 'design', spec: TEST_SPEC },
        stage: o.stage,
      },
    });
    if (o.paid) await tx.payment.create({ data: { orderId: order.id, branchId: s.branchId, kind: 'deposit', method: 'cash', amount: o.paid, staffId: s.staffId } });
    return { id: order.id, number: order.number };
  });
}

/** A tax invoice or credit note of the shop's first order, issued at a moment. */
async function addInvoice(s: TestShop, type: 'invoice' | 'credit_note', total: number, issuedAt: Date): Promise<void> {
  await withTenant(s.tenantId, async (tx) => {
    await tx.invoice.create({
      data: {
        type,
        kind: 'simplified',
        number: await nextNumber(tx, type === 'invoice' ? 'invoice' : 'credit_note'),
        issuedAt,
        orderId: s.orderId,
        branchId: s.branchId,
        invoiceId: type === 'credit_note' ? s.invoiceId : null,
        reason: type === 'credit_note' ? 'إرجاع' : null,
        net: Math.round(total / 1.15),
        vat: total - Math.round(total / 1.15),
        total,
        seller: {},
        lines: [],
        qr: 'AQ==',
        staffId: s.staffId,
      },
    });
  });
}

beforeAll(async () => {
  shop = await createShop('Dashboard');
  other = await createShop('Dashboard other');
  owner = await viewerAs(shop, 'owner');
  reception = await viewerAs(shop, 'reception');
  otherOwner = await viewerAs(other, 'owner');
});

afterAll(async () => {
  await dropShops([shop.tenantId, other.tenantId]);
});

describe('the dashboard', () => {
  it('counts the day’s orders of its own shop only', async () => {
    // The shop: the order every test shop has (promised in a week), one late, one due today, one ready since days and owing.
    await addOrder(shop, { promisedOn: addDays(today, -2), stage: 'sew', quantity: 2 });
    await addOrder(shop, { promisedOn: today, stage: 'cut' });
    const ready = await addOrder(shop, { promisedOn: addDays(today, -5), stage: 'ready', total: 30_000, paid: 10_000 });
    // The other shop: four more open orders and a delivered one, which the shop must not count.
    for (let i = 0; i < 4; i++) await addOrder(other, { promisedOn: addDays(today, -1), stage: 'sew' });
    await addOrder(other, { promisedOn: addDays(today, -1), stage: 'done' });

    const mine = await getDashboard(owner, now);
    expect(mine.today).toBe(today);
    expect(mine.figures.open).toEqual({ orders: 4, pieces: 4 });
    expect(mine.figures.dueToday).toBe(1);
    expect(mine.figures.late).toBe(1);
    expect(mine.figures.ready).toEqual({ orders: 1, toCollect: 20_000 });
    expect(mine.ready.map((o) => o.number)).toEqual([ready.number]);
    // Due today with cutting, sewing, finishing and the check still to do: at risk (rule 7).
    expect(mine.attention.map((a) => a.reason)).toEqual(['late', 'atRisk', 'uncollected']);
    expect(mine.attention[2]?.order.number).toBe(ready.number);

    const theirs = await getDashboard(otherOwner, now);
    expect(theirs.figures.open.orders).toBe(5);
    expect(theirs.figures.late).toBe(4);
    expect(theirs.figures.ready.orders).toBe(0);
  });

  it('adds up sales as invoices less credit notes, in Riyadh weeks from Saturday', async () => {
    const thisWeek = weekStart(today);
    // Friday 21:30 UTC is already Saturday in Riyadh: this week, not the last.
    await addInvoice(shop, 'invoice', 11_500, riyadhMoment(thisWeek, '00:30'));
    await addInvoice(shop, 'credit_note', 5_000, riyadhMoment(thisWeek, '01:00'));
    await addInvoice(shop, 'invoice', 23_000, riyadhMoment(addDays(thisWeek, -7), '12:00'));
    await addInvoice(shop, 'invoice', 99_000, riyadhMoment(addDays(thisWeek, -7 * 12), '12:00'));
    await addInvoice(other, 'invoice', 50_000, riyadhMoment(thisWeek, '12:00'));

    const sales = (await getDashboard(owner, now)).sales;
    expect(sales).toHaveLength(12);
    expect(sales?.at(-1)).toEqual({ start: thisWeek, amount: 28_000 + 11_500 - 5_000 });
    expect(sales?.at(-2)).toEqual({ start: addDays(thisWeek, -7), amount: 23_000 });
    // Twelve weeks back is before the chart starts.
    expect(sales?.reduce((sum, w) => sum + w.amount, 0)).toBe(28_000 + 11_500 - 5_000 + 23_000);
    expect((await getDashboard(otherOwner, now)).sales?.at(-1)?.amount).toBe(28_000 + 50_000);
  });

  it('finds designs waiting a day for the customer, and in-progress designs without measurements', async () => {
    const { waiting, unanswered } = await withTenant(shop.tenantId, async (tx) => {
      const sent = await tx.design.create({
        data: { number: await nextNumber(tx, 'design'), customerId: shop.customerId, profileId: shop.profileId, status: 'sent', spec: TEST_SPEC, createdById: shop.staffId },
      });
      await tx.designLink.create({
        data: { tokenHash: randomUUID(), designId: sent.id, version: 1, createdById: shop.staffId, expiresAt: new Date(now.getTime() + 86_400_000), createdAt: new Date(now.getTime() - 2 * 86_400_000) },
      });
      const son = await tx.customerProfile.create({ data: { customerId: shop.customerId, name: 'ابن العميل', relation: 'son' } });
      const draft = await tx.design.create({
        data: { number: await nextNumber(tx, 'design'), customerId: shop.customerId, profileId: son.id, status: 'draft', spec: TEST_SPEC, createdById: shop.staffId },
      });
      return { waiting: sent.id, unanswered: draft.id };
    });

    const designs = (await getDashboard(owner, now)).designs;
    // The test shop's own design was sent today: it waits, but not yet a day.
    expect(designs?.waiting.map((d) => d.id)).toContain(waiting);
    expect(designs?.waiting.map((d) => d.id)).toContain(shop.designId);
    expect(designs?.unanswered.count).toBe(1);
    expect(designs?.unanswered.oldest?.id).toBe(waiting);
    expect(designs?.toMeasure).toEqual([{ id: unanswered, personName: 'ابن العميل', freshness: 'none' }]);
    expect((await getDashboard(otherOwner, now)).designs?.unanswered.count).toBe(0);
  });

  it('shows today’s fittings and the messages that failed this week', async () => {
    // An order has one booked fitting at a time: the test shops' own is in three days.
    const fitted = await addOrder(shop, { promisedOn: addDays(today, 5), stage: 'sew' });
    const failedLongAgo = await withTenant(shop.tenantId, async (tx) => {
      await tx.fitting.create({ data: { orderId: fitted.id, at: riyadhMoment(today, '23:30') } });
      await tx.outboundMessage.create({
        data: { kind: 'ready', customerId: shop.customerId, orderId: shop.orderId, channel: 'sms', to: '+966551234821', language: 'ar', body: 'x', status: 'failed', sendAt: now },
      });
      const old = await tx.outboundMessage.create({
        data: { kind: 'ready', customerId: shop.customerId, orderId: shop.orderId, channel: 'sms', to: '+966551234821', language: 'ar', body: 'x', status: 'failed', sendAt: now },
      });
      return old.id;
    });
    // One failed long ago: the outbox keeps it, the suggestion doesn't count it.
    await asOwner((c) => c.query(`UPDATE outbound_messages SET updated_at = now() - interval '8 days' WHERE id = $1`, [failedLongAgo]));
    const theirs = await addOrder(other, { promisedOn: addDays(today, 5), stage: 'sew' });
    await withTenant(other.tenantId, (tx) => tx.fitting.create({ data: { orderId: theirs.id, at: riyadhMoment(today, '12:00') } }));

    const mine = await getDashboard(owner, now);
    expect(mine.fittings?.map((f) => [f.number, f.time, f.status])).toEqual([[fitted.number, '23:30', 'booked']]);
    expect(mine.failedMessages).toBe(1);
    expect((await getDashboard(otherOwner, now)).fittings).toHaveLength(1);
  });

  it('gives each part to the roles that open it', async () => {
    const front = await getDashboard(reception, now);
    expect(front.figures).toEqual((await getDashboard(owner, now)).figures);
    expect(front.fittings).not.toBeNull();
    expect(front.designs).not.toBeNull();
    // Sales are finance, the outbox is the owner's.
    expect(front.sales).toBeNull();
    expect(front.failedMessages).toBeNull();
    for (const role of ['driver', 'tailor', 'qc'] as const) {
      await expect(getDashboard(await viewerAs(shop, role), now)).rejects.toBeInstanceOf(PermissionError);
    }
  });

  it('reads Ramadan and Eid al-Fitr from the table of Hijri dates', async () => {
    const { ramadan } = await getDashboard(owner, now);
    expect(ramadan).not.toBeNull();
    if (!ramadan) return;
    expect(ramadan.eid > today).toBe(true);
    expect(daysBetween(ramadan.starts, ramadan.eid)).toBeGreaterThanOrEqual(29);
    expect(daysBetween(ramadan.starts, ramadan.eid)).toBeLessThanOrEqual(30);
  });
});
