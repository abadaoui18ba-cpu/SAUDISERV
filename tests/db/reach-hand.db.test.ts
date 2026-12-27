/**
 * A campaign in a shop with no provider connected (decision 475): someone at the shop sends each message from
 * its own WhatsApp, in the day's hours, so many a day, and what waits too long closes by itself.
 */
import { randomUUID } from 'node:crypto';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { HAND_OFFER_WAIT_DAYS, HAND_OFFERS_A_DAY } from '@/domain/messages';
import type { Role } from '@/domain/roles';
import { changeByHand, listMessagesToSend, outbox } from '@/server/messages';
import { moduleAlerts, switchModule } from '@/server/modules/gate';
import { campaignsView, campaignView, stopCampaign, writeCampaign } from '@/server/modules/reach/campaigns';
import type { Viewer } from '@/server/permissions';
import { withTenant } from '@/server/tenant';
import { asOwner, createShop, dropShops } from './helpers';

// No provider, whatever the .env says: the settings are read when a service first needs them.
vi.hoisted(() => {
  process.env.SMS_DRIVER = 'hand';
});

const shops: string[] = [];
afterAll(async () => {
  vi.useRealTimers();
  await dropShops(shops);
});
/** A Wednesday noon in Riyadh. */
const NOON = new Date('2027-01-20T09:00:00Z');
const at = (time: string | Date) => vi.setSystemTime(time);
beforeEach(() => void vi.useFakeTimers({ toFake: ['Date'], now: NOON }));

/** A shop with the marketing on and so many customers who agreed to offers. */
async function newShop(label: string, people: number) {
  vi.useRealTimers();
  const shop = await createShop(label);
  shops.push(shop.tenantId);
  vi.useFakeTimers({ toFake: ['Date'], now: NOON });
  await asOwner(async (c) => {
    await c.query("UPDATE tenants SET trial_ends_at = '2028-01-01' WHERE id = $1", [shop.tenantId]);
    await c.query('UPDATE customers SET marketing_consent = false WHERE tenant_id = $1', [shop.tenantId]);
    await c.query("UPDATE outbound_messages SET status = 'cancelled' WHERE tenant_id = $1 AND status = 'queued'", [shop.tenantId]);
  });
  const viewer = async (role: Role): Promise<Viewer> => {
    const staff = await withTenant(shop.tenantId, (tx) => tx.staff.create({ data: { branchId: shop.branchId, nameAr: `موظف ${role}`, role } }));
    return { userId: randomUUID(), sessionId: 'test', mobile: null, email: null, tenantId: shop.tenantId, staffId: staff.id, role, branchId: shop.branchId, nameAr: staff.nameAr, nameEn: null, shopNameAr: 'محل', shopNameEn: null, isDemo: false };
  };
  const owner = await viewer('owner');
  await withTenant(shop.tenantId, (tx) =>
    tx.customer.createMany({
      data: Array.from({ length: people }, (_, i) => ({ name: `عميل ${i + 1}`, nameKey: `عميل ${i + 1}`, mobile: `+9665${String(10_000_000 + i)}`, homeBranchId: shop.branchId, channel: 'whatsapp' as const, marketingConsent: true, marketingConsentAt: NOON })),
    }),
  );
  expect(await switchModule(owner, 'reach', true)).toEqual({ ok: true });
  const alerts = async () => (await withTenant(shop.tenantId, (tx) => moduleAlerts(tx))).filter((a) => a.key === 'reachSend');
  const sent = await writeCampaign(owner, { group: 'all', name: 'أقمشة الموسم', bodyAr: 'حياك الله {name}، وصلت أقمشة جديدة.', bodyEn: '' });
  if (!sent.ok) throw new Error(JSON.stringify(sent));
  return { ...shop, owner, reception: await viewer('reception'), driver: await viewer('driver'), alerts, campaign: sent.id, people: sent.people };
}

describe('offers sent by hand', () => {
  it('wait for the shop, in the day’s hours, so many a day', async () => {
    const shop = await newShop('H1', HAND_OFFERS_A_DAY + 5), view = async () => (await campaignView(shop.reception, shop.campaign))!;
    expect(shop.people).toBe(HAND_OFFERS_A_DAY + 5);
    const first = await view();
    expect(first).toMatchObject({ byHand: true, today: { sent: 0, most: HAND_OFFERS_A_DAY }, opensAt: null, row: { waiting: HAND_OFFERS_A_DAY + 5, sent: 0 } });
    expect(first.toSend).toHaveLength(HAND_OFFERS_A_DAY);
    expect(first.toSend[0]).toMatchObject({ customerName: expect.stringMatching(/^عميل \d+$/), task: 'waiting', order: null, design: null });
    // The shop's name before the words, the customer's first name in them, and the link that stops offers after them.
    expect(decodeURIComponent(first.toSend[0]!.hand.href)).toMatch(/محل H1: حياك الله عميل، وصلت أقمشة جديدة\.\n.*https?:/);
    // They aren't among the messages of the orders, and the dashboard says how many may go today.
    expect(await listMessagesToSend(shop.reception)).toEqual([]);
    expect(await shop.alerts()).toEqual([{ key: 'reachSend', count: HAND_OFFERS_A_DAY, href: '/marketing?tab=campaigns' }]);

    // The outbox opens no more of them than the day has left, and says when the others may go.
    const inOutbox = async () => (await outbox(shop.owner, 'waiting')).rows.filter((r) => r.kind === 'marketing' && r.status === 'queued');
    const opens = async () => (await inOutbox()).filter((r) => r.hand).length, held = async () => new Set((await inOutbox()).filter((r) => !r.hand).map((r) => r.sendAt.toISOString()));
    expect(await opens()).toBe(HAND_OFFERS_A_DAY);
    expect(await held()).toEqual(new Set(['2027-01-21T06:00:00.000Z']));

    // At night nothing goes, whoever presses.
    at('2027-01-20T18:30:00Z');
    expect(await opens()).toBe(0);
    expect(await held()).toEqual(new Set(['2027-01-21T06:00:00.000Z']));
    expect(await view()).toMatchObject({ opensAt: new Date('2027-01-21T06:00:00Z'), toSend: [] });
    expect(await shop.alerts()).toEqual([]);
    expect(await changeByHand(shop.reception, first.toSend[0]!.id, 'sent')).toEqual({ ok: false });

    at(NOON);
    const ids = first.toSend.map((m) => m.id);
    for (const id of ids) expect(await changeByHand(shop.reception, id, 'sent')).toMatchObject({ ok: true });
    const after = await view();
    expect(after).toMatchObject({ today: { sent: HAND_OFFERS_A_DAY }, row: { sent: HAND_OFFERS_A_DAY, waiting: 5 } });
    expect(after.toSend.filter((m) => m.task === 'waiting')).toEqual([]);
    expect([(await inOutbox()).length, await opens()]).toEqual([5, 0]);
    expect(await shop.alerts()).toEqual([]);
    const waiting = await withTenant(shop.tenantId, (tx) => tx.outboundMessage.findFirstOrThrow({ where: { batchId: shop.campaign, status: 'queued' }, select: { id: true } }));
    expect(await changeByHand(shop.reception, waiting.id, 'sent')).toEqual({ ok: false });
    // One pressed by mistake is taken back, and another may go.
    expect(await changeByHand(shop.reception, ids[0]!, 'back')).toMatchObject({ ok: true });
    expect(await changeByHand(shop.reception, waiting.id, 'sent')).toMatchObject({ ok: true });

    // The next day the rest may.
    at('2027-01-21T09:00:00Z');
    expect((await view()).toSend.filter((m) => m.task === 'waiting')).toHaveLength(5);
    // One who stopped offers meanwhile isn't written to.
    const last = (await view()).toSend.at(-1)!;
    await withTenant(shop.tenantId, async (tx) => {
      const m = await tx.outboundMessage.findUniqueOrThrow({ where: { id: last.id }, select: { customerId: true } });
      await tx.customer.update({ where: { id: m.customerId }, data: { marketingConsent: false, marketingConsentAt: new Date() } });
    });
    expect((await view()).toSend.some((m) => m.id === last.id)).toBe(false);
    expect(await changeByHand(shop.reception, last.id, 'sent')).toEqual({ ok: false });
  }, 60_000);

  it('close by themselves after a fortnight, and stop when the owner stops the campaign', async () => {
    const shop = await newShop('H2', 3), view = async () => (await campaignView(shop.owner, shop.campaign))!;
    at(new Date(NOON.getTime() + (HAND_OFFER_WAIT_DAYS - 1) * 86_400_000));
    expect((await view()).toSend).toHaveLength(3);
    at(new Date(NOON.getTime() + HAND_OFFER_WAIT_DAYS * 86_400_000));
    expect((await view()).toSend).toEqual([]);
    at(NOON);
    const [first] = (await view()).toSend;
    expect(await stopCampaign(shop.owner, shop.campaign)).toEqual({ ok: true, stopped: 3 });
    // Nobody brings back one of a campaign the owner stopped.
    expect(await changeByHand(shop.owner, first!.id, 'back')).toEqual({ ok: false });
    expect((await view()).toSend).toEqual([]);
    expect((await campaignsView(shop.reception)).rows).toEqual([]);
  });
});
