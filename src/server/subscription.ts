import 'server-only';
import { cache } from 'react';
import { modulesIn } from '@/domain/modules';
import { byPrice, type Pack } from '@/domain/packs';
import { NO_SETTINGS, type SubscriptionSettings } from '@/domain/subscription';
import type { Pack as PackRow } from '@/generated/prisma/client';
import { db } from './db';
import { env } from './env';
import { isUuid } from './ids';
import type { TenantDb } from './tenant';

/*
 * Khayt's subscription settings and plans (decisions 295, 296 and 312 to 314): the bank account
 * and the contact that Khayt's admins type in the console, and the plans they make, for the
 * subscription page. Global tables: this module reads them, src/server/admin/subscription.ts
 * writes them.
 */

export async function subscriptionSettings(): Promise<SubscriptionSettings> {
  const row = await db().subscriptionSettings.findUnique({ where: { id: 1 } });
  if (!row) return NO_SETTINGS;
  return { bankName: row.bankName, accountName: row.accountName, iban: row.iban, contactEmail: row.contactEmail, whatsapp: row.whatsapp };
}

/** Where a shop sends its receipt and its questions: the console's address, or SUPPORT_EMAIL; and the WhatsApp number. */
export function contactOf(settings: SubscriptionSettings): { email: string | null; whatsapp: string | null } {
  return { email: settings.contactEmail ?? env().SUPPORT_EMAIL ?? null, whatsapp: settings.whatsapp };
}

/** The same, read once for a page that shows it in more than one place. */
export const khaytContact = cache(async () => contactOf(await subscriptionSettings()));

/** When Khayt's admins last saved the settings (the console's page); null before the first time. */
export async function subscriptionSettingsChangedAt(): Promise<Date | null> {
  const row = await db().subscriptionSettings.findUnique({ where: { id: 1 }, select: { updatedAt: true } });
  return row?.updatedAt ?? null;
}

/* ------------------------------------------------------------------ Plans */

/** A plan as kept, as the rules read it. */
export function packOf(row: PackRow): Pack {
  return {
    id: row.id,
    nameAr: row.nameAr,
    nameEn: row.nameEn,
    lineAr: row.lineAr,
    lineEn: row.lineEn,
    prices: { month: row.monthPrice, year: row.yearPrice },
    limits: { pointsOfSale: row.pointsOfSale, workshops: row.workshops, team: row.team, tablets: row.tablets },
    extras: {
      pointsOfSale: { month: row.extraPointOfSaleMonth, year: row.extraPointOfSaleYear },
      workshops: { month: row.extraWorkshopMonth, year: row.extraWorkshopYear },
    },
    modules: modulesIn(row.modules),
    shown: row.shown,
    retired: row.retiredAt !== null,
  };
}

/**
 * Khayt's plans, cheapest first: every one for the console (the retired last), or those a shop
 * may see on its subscription page (shown and not retired).
 */
export async function listPacks(which: 'all' | 'shown'): Promise<Pack[]> {
  const rows = await db().pack.findMany({ where: which === 'shown' ? { shown: true, retiredAt: null } : {}, orderBy: { createdAt: 'asc' } });
  return rows
    .map(packOf)
    .sort(byPrice)
    .sort((a, b) => Number(a.retired) - Number(b.retired));
}

/** One plan, retired or not; null when there is none with that id. */
export async function packById(id: string | null): Promise<Pack | null> {
  if (!id || !isUuid(id)) return null;
  const row = await db().pack.findUnique({ where: { id } });
  return row ? packOf(row) : null;
}

/** A plan's names, read on a connection already held (a shop's transaction, which may not ask for a second one). */
export async function packNamesIn(tx: Pick<TenantDb, '$queryRaw'>, id: string | null): Promise<{ nameAr: string; nameEn: string | null } | null> {
  if (!id) return null;
  const [row] = await tx.$queryRaw<{ nameAr: string; nameEn: string | null }[]>`SELECT name_ar AS "nameAr", name_en AS "nameEn" FROM packs WHERE id = ${id}::uuid`;
  return row ?? null;
}

/** When a plan was made and last changed, for the console. */
export async function packDates(id: string): Promise<{ createdAt: Date; updatedAt: Date } | null> {
  if (!isUuid(id)) return null;
  return db().pack.findUnique({ where: { id }, select: { createdAt: true, updatedAt: true } });
}
