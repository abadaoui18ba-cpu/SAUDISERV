import 'server-only';
import { addedDays, canAddDays, EXTRA_DAYS, paidTime, periodPrice, REFERENCE_MAX, type Period, type SubscriptionSettings } from '@/domain/subscription';
import type { Admin } from '../admins';
import { audit } from '../audit';
import { db } from '../db';
import { isUuid } from '../ids';
import { subscriptionSettings } from '../subscription';
import { withTenant } from '../tenant';
import { recordAdmin } from './record';

/*
 * What Khayt's team does about a shop's subscription in the console (decisions 297 and 298), and
 * Khayt's subscription settings (decision 296). Only for src/app/admin, behind requireAdmin(). A
 * change is written in the shop's own transaction: its row, its activity record (the shop sees
 * that Khayt's team opened it until a date), and Khayt's record of who did it, with what.
 */

export type SubscriptionChange = { ok: true; until: Date } | { ok: false; reason: 'notFound' | 'demo' | 'paid' | 'days' | 'reference' };

const PLAN = { isDemo: true, trialStartsAt: true, trialEndsAt: true, paidUntil: true } as const;

/**
 * A payment Khayt's team confirmed: the shop is open for a month or a year more, following on
 * from its free days or paid time. Keeps that period's price as it is now, and the transfer's
 * reference when typed.
 */
export async function confirmPayment(admin: Admin, shopId: string, period: Period, typedReference: string, now: Date = new Date()): Promise<SubscriptionChange> {
  if (!isUuid(shopId)) return { ok: false, reason: 'notFound' };
  const reference = typedReference.trim().replace(/\s+/g, ' ') || null;
  if (reference && reference.length > REFERENCE_MAX) return { ok: false, reason: 'reference' };
  const price = periodPrice(await subscriptionSettings(), period);
  return withTenant(shopId, async (tx) => {
    await tx.$queryRaw`SELECT id FROM tenants WHERE id = ${shopId}::uuid FOR UPDATE`;
    const shop = await tx.tenant.findUnique({ where: { id: shopId }, select: PLAN });
    if (!shop) return { ok: false, reason: 'notFound' };
    if (shop.isDemo) return { ok: false, reason: 'demo' };
    const { from, until } = paidTime(shop, period, now);
    await tx.tenant.update({ where: { id: shopId }, data: { paidUntil: until } });
    await audit(tx, { actorId: null, action: 'shop.subscribed', entity: 'tenant', entityId: shopId, after: { until: until.toISOString() } });
    await recordAdmin(tx, admin, 'shop.payment', {
      shopId,
      details: { period, amount: price, reference, from: from.toISOString(), until: until.toISOString() },
    });
    return { ok: true, until };
  });
}

/** Free days Khayt's team added (1 to 30), to a shop that has no paid time running. */
export async function addFreeDays(admin: Admin, shopId: string, days: number, now: Date = new Date()): Promise<SubscriptionChange> {
  if (!isUuid(shopId)) return { ok: false, reason: 'notFound' };
  if (!Number.isInteger(days) || days < EXTRA_DAYS.min || days > EXTRA_DAYS.max) return { ok: false, reason: 'days' };
  return withTenant(shopId, async (tx) => {
    await tx.$queryRaw`SELECT id FROM tenants WHERE id = ${shopId}::uuid FOR UPDATE`;
    const shop = await tx.tenant.findUnique({ where: { id: shopId }, select: PLAN });
    if (!shop) return { ok: false, reason: 'notFound' };
    if (!canAddDays(shop, now)) return { ok: false, reason: shop.isDemo ? 'demo' : 'paid' };
    const until = addedDays(shop, days, now);
    await tx.tenant.update({ where: { id: shopId }, data: { trialEndsAt: until } });
    await audit(tx, { actorId: null, action: 'shop.trial_extended', entity: 'tenant', entityId: shopId, after: { until: until.toISOString() } });
    await recordAdmin(tx, admin, 'shop.add_days', { shopId, details: { days, until: until.toISOString() } });
    return { ok: true, until };
  });
}

/** Khayt's subscription settings as typed (checked by the action), and Khayt's record of the change. */
export async function saveSubscriptionSettings(admin: Admin, settings: SubscriptionSettings): Promise<void> {
  await db().$transaction(async (tx) => {
    await tx.subscriptionSettings.upsert({ where: { id: 1 }, create: { id: 1, ...settings }, update: settings });
    await recordAdmin(tx, admin, 'settings.subscription', { details: { ...settings } });
  });
}
