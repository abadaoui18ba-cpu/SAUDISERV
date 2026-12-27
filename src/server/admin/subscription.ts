import 'server-only';
import { modulesIn } from '@/domain/modules';
import { chooseNumbers, itemsOver, packPrice, type ExtraItem, type Pack, type PackInput, type PackItem, type PackLimits } from '@/domain/packs';
import { addedDays, canAddDays, EXTRA_DAYS, paidTime, REFERENCE_MAX, referenceKey, shopAccess, type Period, type SubscriptionSettings } from '@/domain/subscription';
import type { Admin } from '../admins';
import { audit } from '../audit';
import { db } from '../db';
import { isUuid } from '../ids';
import { lockPlan, shopCounts } from '../limits';
import { LOCK } from '../locks';
import { plannedModules } from '../modules/gate';
import { saveOnce, type SavedBefore, type Send } from '../once';
import { packById, packNamesIn } from '../subscription';
import type { TenantDb } from '../tenant';
import { recordAdmin } from './record';

/*
 * What Khayt's team does about a shop's subscription in the console (decisions 297, 298, 315 and
 * 316), Khayt's plans (decisions 312 to 314) and its subscription settings (decision 296). Only
 * for src/app/admin, behind requireAdmin(). A change to a shop is written in the shop's own
 * transaction: its row, its activity record (the shop sees that Khayt's team opened it until a
 * date, or changed its plan), and Khayt's record of who did it, with what. It is made once per
 * send of its form (decision 347): pressed again after the connection dropped, a payment doesn't
 * give the shop a second month.
 */

/** The form's send (src/server/once.ts), and the reference that Khayt's admin said is another transfer's (referenceKey). */
export interface ChangeSend {
  send?: Send | null;
  otherTransfer?: string | null;
}

export type SubscriptionChange = { ok: true; until: Date } | { ok: false; reason: 'notFound' | 'demo' | 'paid' | 'days' } | SavedBefore<object>;

/** Why a payment or a plan change was refused. */
export type PlanRefusal =
  | { ok: false; reason: 'notFound' | 'demo' | 'reference' | 'pack' | 'notPaid' }
  /** A number of extras isn't one the plan sells */
  | { ok: false; reason: 'numbers'; problems: Partial<Record<ExtraItem, { min: number }>> }
  /** The shop has more open than those numbers cover */
  | { ok: false; reason: 'over'; items: PackItem[] }
  /** Khayt's record has a payment or a plan change with this reference already (decision 367) */
  | { ok: false; reason: 'referenceUsed'; key: string; used: UsedReference }
  | SavedBefore<object>;

/** Where a transfer's reference was used before: the shop then (its names now; null once it is gone), when, and the amount of a payment. */
export interface UsedReference {
  at: Date;
  shop: { nameAr: string; nameEn: string | null } | null;
  sameShop: boolean;
  amount: number | null;
}

/** The plan and the numbers Khayt's admin chose: the numbers as typed, for a flexible plan. */
export interface PlanChoice {
  packId: string;
  numbers: Partial<Record<ExtraItem, string>>;
}

const PLAN = { isDemo: true, trialStartsAt: true, trialEndsAt: true, paidUntil: true } as const;

/** The answer with its date, which an answer kept for a second send (saveOnce) holds as text. */
const dated = <R extends object>(answer: R): R => ('until' in answer ? { ...answer, until: new Date(answer.until as Date) } : answer);

function referenceOf(typed: string): { ok: true; reference: string | null } | { ok: false } {
  const reference = typed.trim().replace(/\s+/g, ' ') || null;
  return reference && reference.length > REFERENCE_MAX ? { ok: false } : { ok: true, reference };
}

/**
 * The payment or plan change that carries this reference already, unless Khayt's admin said it is
 * another transfer: a receipt sent twice, or for two shops, would open a shop that hasn't paid.
 * Two admins at once with the same reference wait for each other.
 */
async function usedBefore(
  tx: TenantDb,
  shopId: string,
  reference: string | null,
  otherTransfer: string | null | undefined,
): Promise<{ ok: false; reason: 'referenceUsed'; key: string; used: UsedReference } | null> {
  const key = referenceKey(reference);
  if (!key || otherTransfer === key) return null;
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(${LOCK.transferReference}::int, hashtext(${key}))`;
  const [row] = await tx.$queryRaw<{ at: Date; shop_id: string | null; amount: number | null; name_ar: string | null; name_en: string | null }[]>`
    SELECT e.at, e.shop_id, (e.details->>'amount')::int AS amount, n.name_ar, n.name_en
      FROM (SELECT at, id, shop_id, details FROM admin_events
             WHERE action IN ('shop.payment', 'shop.plan') AND details->>'referenceKey' = ${key}
             ORDER BY at DESC, id DESC LIMIT 1) e
      LEFT JOIN LATERAL app_shop_names(ARRAY[e.shop_id]) n ON true`;
  if (!row) return null;
  const shop = row.name_ar === null ? null : { nameAr: row.name_ar, nameEn: row.name_en };
  return { ok: false, reason: 'referenceUsed', key, used: { at: row.at, shop, sameShop: row.shop_id === shopId, amount: row.amount } };
}

/** The plan chosen, if it may be given, and its numbers. */
async function chosen(choice: PlanChoice): Promise<{ ok: true; pack: Pack; limits: PackLimits } | PlanRefusal> {
  const pack = await packById(choice.packId);
  if (!pack || pack.retired) return { ok: false, reason: 'pack' };
  const numbers = chooseNumbers(pack, choice.numbers);
  if (!numbers.ok) return { ok: false, reason: 'numbers', problems: numbers.problems };
  return { ok: true, pack, limits: numbers.limits };
}

/**
 * Locks the shop's plan and its row (in that order, as the branch, team and tablet services lock
 * the plan first), and checks that what it has open fits the numbers.
 */
async function lockedShop(tx: TenantDb, shopId: string, limits: PackLimits, now: Date) {
  await lockPlan(tx, shopId);
  await tx.$queryRaw`SELECT id FROM tenants WHERE id = ${shopId}::uuid FOR UPDATE`;
  const shop = await tx.tenant.findUnique({ where: { id: shopId }, select: { ...PLAN, packId: true } });
  const over = shop ? itemsOver(limits, await shopCounts(tx, now)) : [];
  return { shop, over };
}

const packColumns = (pack: Pack, limits: PackLimits) => ({
  packId: pack.id,
  packPointsOfSale: limits.pointsOfSale,
  packWorkshops: limits.workshops,
  packTeam: limits.team,
  packTablets: limits.tablets,
  packModules: [...pack.modules],
});

/** The plan as Khayt's record keeps it: its name then, and the numbers given. */
const planDetails = (pack: Pack, limits: PackLimits) => ({ id: pack.id, nameAr: pack.nameAr, nameEn: pack.nameEn, limits, modules: pack.modules });

/**
 * A payment Khayt's team confirmed (decision 315): the shop is on the plan chosen, with the
 * numbers chosen, for a month or a year more, following on from its free days or paid time.
 * Keeps the price those make now, and the transfer's reference when typed.
 */
export async function confirmPayment(
  admin: Admin,
  shopId: string,
  period: Period,
  choice: PlanChoice,
  typedReference: string,
  now: Date = new Date(),
  { send = null, otherTransfer }: ChangeSend = {},
): Promise<{ ok: true; until: Date } | PlanRefusal> {
  if (!isUuid(shopId)) return { ok: false, reason: 'notFound' };
  const reference = referenceOf(typedReference);
  if (!reference.ok) return { ok: false, reason: 'reference' };
  const plan = await chosen(choice);
  if (!plan.ok) return plan;
  const { pack, limits } = plan;
  const answer = await saveOnce(shopId, send, 'subscription.payment', async (tx) => {
    const { shop, over } = await lockedShop(tx, shopId, limits, now);
    if (!shop) return { ok: false, reason: 'notFound' } as const;
    if (shop.isDemo) return { ok: false, reason: 'demo' } as const;
    if (over.length) return { ok: false, reason: 'over', items: over } as const;
    const used = await usedBefore(tx, shopId, reference.reference, otherTransfer);
    if (used) return used;
    const { from, until } = paidTime(shop, period, now);
    await tx.tenant.update({ where: { id: shopId }, data: { paidUntil: until, ...packColumns(pack, limits) } });
    await audit(tx, {
      actorId: null,
      action: 'shop.subscribed',
      entity: 'tenant',
      entityId: shopId,
      after: { until: until.toISOString(), plan: pack.nameAr, planEn: pack.nameEn },
    });
    await recordAdmin(tx, admin, 'shop.payment', {
      shopId,
      details: {
        period,
        amount: packPrice(pack, period, limits),
        reference: reference.reference,
        referenceKey: referenceKey(reference.reference),
        from: from.toISOString(),
        until: until.toISOString(),
        plan: planDetails(pack, limits),
      },
    });
    return { ok: true, until } as const;
  });
  return dated(answer);
}

/**
 * Moves a shop whose paid time runs to another plan, or other numbers (decision 316): at once, its
 * paid time keeping its end. What it costs is agreed and transferred outside the app; its
 * reference is kept in Khayt's record.
 */
export async function changePlan(
  admin: Admin,
  shopId: string,
  choice: PlanChoice,
  typedReference: string,
  now: Date = new Date(),
  { send = null, otherTransfer }: ChangeSend = {},
): Promise<{ ok: true } | PlanRefusal> {
  if (!isUuid(shopId)) return { ok: false, reason: 'notFound' };
  const reference = referenceOf(typedReference);
  if (!reference.ok) return { ok: false, reason: 'reference' };
  const plan = await chosen(choice);
  if (!plan.ok) return plan;
  const { pack, limits } = plan;
  return saveOnce(shopId, send, 'subscription.plan', async (tx) => {
    const { shop, over } = await lockedShop(tx, shopId, limits, now);
    if (!shop) return { ok: false, reason: 'notFound' } as const;
    if (shop.isDemo) return { ok: false, reason: 'demo' } as const;
    if (shopAccess(shop, now).state !== 'paid') return { ok: false, reason: 'notPaid' } as const;
    if (over.length) return { ok: false, reason: 'over', items: over } as const;
    const used = await usedBefore(tx, shopId, reference.reference, otherTransfer);
    if (used) return used;
    const before = await tx.tenant.findUniqueOrThrow({
      where: { id: shopId },
      select: { packId: true, packPointsOfSale: true, packWorkshops: true, packTeam: true, packTablets: true, packModules: true },
    });
    await tx.tenant.update({ where: { id: shopId }, data: packColumns(pack, limits) });
    const was = await packNamesIn(tx, before.packId);
    await audit(tx, {
      actorId: null,
      action: 'shop.plan_changed',
      entity: 'tenant',
      entityId: shopId,
      before: { plan: was?.nameAr ?? null, planEn: was?.nameEn ?? null },
      after: { plan: pack.nameAr, planEn: pack.nameEn },
    });
    await recordAdmin(tx, admin, 'shop.plan', {
      shopId,
      details: {
        reference: reference.reference,
        referenceKey: referenceKey(reference.reference),
        before: {
          id: before.packId,
          nameAr: was?.nameAr ?? null,
          nameEn: was?.nameEn ?? null,
          limits: { pointsOfSale: before.packPointsOfSale, workshops: before.packWorkshops, team: before.packTeam, tablets: before.packTablets },
          modules: before.packModules,
        },
        plan: planDetails(pack, limits),
      },
    });
    return { ok: true } as const;
  });
}

/** Free days Khayt's team added (1 to 30), to a shop that has no paid time running. */
export async function addFreeDays(admin: Admin, shopId: string, days: number, now: Date = new Date(), send: Send | null = null): Promise<SubscriptionChange> {
  if (!isUuid(shopId)) return { ok: false, reason: 'notFound' };
  if (!Number.isInteger(days) || days < EXTRA_DAYS.min || days > EXTRA_DAYS.max) return { ok: false, reason: 'days' };
  const answer = await saveOnce(shopId, send, 'subscription.days', async (tx) => {
    await tx.$queryRaw`SELECT id FROM tenants WHERE id = ${shopId}::uuid FOR UPDATE`;
    const shop = await tx.tenant.findUnique({ where: { id: shopId }, select: PLAN });
    if (!shop) return { ok: false, reason: 'notFound' } as const;
    if (!canAddDays(shop, now)) return { ok: false, reason: shop.isDemo ? 'demo' : 'paid' } as const;
    const until = addedDays(shop, days, now);
    await tx.tenant.update({ where: { id: shopId }, data: { trialEndsAt: until } });
    await audit(tx, { actorId: null, action: 'shop.trial_extended', entity: 'tenant', entityId: shopId, after: { until: until.toISOString() } });
    await recordAdmin(tx, admin, 'shop.add_days', { shopId, details: { days, until: until.toISOString() } });
    return { ok: true, until } as const;
  });
  return dated(answer);
}

/** Khayt's subscription settings as typed (checked by the action), and Khayt's record of the change. */
export async function saveSubscriptionSettings(admin: Admin, settings: SubscriptionSettings): Promise<void> {
  await db().$transaction(async (tx) => {
    await tx.subscriptionSettings.upsert({ where: { id: 1 }, create: { id: 1, ...settings }, update: settings });
    await recordAdmin(tx, admin, 'settings.subscription', { details: { ...settings } });
  });
}

/** The contact alone, from the command on the server (scripts/contact.ts, decision 379): what isn't given stays as it is. */
export async function saveContact(contact: Partial<Pick<SubscriptionSettings, 'contactEmail' | 'whatsapp'>>): Promise<void> {
  await db().subscriptionSettings.upsert({ where: { id: 1 }, create: { id: 1, ...contact }, update: contact });
}

/* ------------------------------------------------------------------ Plans */

const packRow = (pack: PackInput) => ({
  nameAr: pack.nameAr,
  nameEn: pack.nameEn,
  lineAr: pack.lineAr,
  lineEn: pack.lineEn,
  monthPrice: pack.prices.month,
  yearPrice: pack.prices.year,
  pointsOfSale: pack.limits.pointsOfSale,
  workshops: pack.limits.workshops,
  team: pack.limits.team,
  tablets: pack.limits.tablets,
  extraPointOfSaleMonth: pack.extras.pointsOfSale.month,
  extraPointOfSaleYear: pack.extras.pointsOfSale.year,
  extraWorkshopMonth: pack.extras.workshops.month,
  extraWorkshopYear: pack.extras.workshops.year,
  modules: [...pack.modules],
  shown: pack.shown,
});

/**
 * A plan made (id null) or changed, as typed (checked by the action): what it gives from then on
 * (decision 314). Shops on it keep what they paid for until their next payment. Its sections are
 * those a plan may give (decision 420); one that this Khayt doesn't offer stays as the plan has it.
 */
export async function savePack(admin: Admin, id: string | null, pack: PackInput): Promise<{ ok: true; id: string } | { ok: false; reason: 'notFound' }> {
  if (id !== null && !isUuid(id)) return { ok: false, reason: 'notFound' };
  return db().$transaction(async (tx) => {
    const before = id === null ? null : await tx.pack.findUnique({ where: { id }, select: { modules: true } });
    if (id !== null && !before) return { ok: false, reason: 'notFound' } as const;
    const offered: readonly string[] = plannedModules();
    const modules = modulesIn([...pack.modules.filter((m) => offered.includes(m)), ...(before?.modules ?? []).filter((m) => !offered.includes(m))]);
    const data = packRow({ ...pack, modules });
    const row = id === null ? await tx.pack.create({ data, select: { id: true } }) : await tx.pack.update({ where: { id }, data, select: { id: true } });
    await recordAdmin(tx, admin, id === null ? 'plan.create' : 'plan.update', { details: { id: row.id, ...pack, modules } });
    return { ok: true, id: row.id } as const;
  });
}

/** A plan retired (no longer shown nor given) or brought back (decision 314). */
export async function retirePack(admin: Admin, id: string, retire: boolean, now: Date = new Date()): Promise<boolean> {
  if (!isUuid(id)) return false;
  return db().$transaction(async (tx) => {
    const pack = await tx.pack.findUnique({ where: { id }, select: { nameAr: true, nameEn: true, retiredAt: true } });
    if (!pack || (pack.retiredAt !== null) === retire) return false;
    await tx.pack.update({ where: { id }, data: { retiredAt: retire ? now : null } });
    await recordAdmin(tx, admin, retire ? 'plan.retire' : 'plan.restore', { details: { id, nameAr: pack.nameAr, nameEn: pack.nameEn } });
    return true;
  });
}
