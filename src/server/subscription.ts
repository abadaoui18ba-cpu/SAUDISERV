import 'server-only';
import { NO_SETTINGS, type SubscriptionSettings } from '@/domain/subscription';
import { db } from './db';
import { env } from './env';

/*
 * Khayt's subscription settings (decisions 295 and 296): the prices, the bank account and the
 * contact that Khayt's admins type in the console, for the subscription page. A global table of
 * one row: this module reads it, src/server/admin/subscription.ts writes it.
 */

export async function subscriptionSettings(): Promise<SubscriptionSettings> {
  const row = await db().subscriptionSettings.findUnique({ where: { id: 1 } });
  if (!row) return NO_SETTINGS;
  return {
    monthPrice: row.monthPrice,
    yearPrice: row.yearPrice,
    bankName: row.bankName,
    accountName: row.accountName,
    iban: row.iban,
    contactEmail: row.contactEmail,
    whatsapp: row.whatsapp,
  };
}

/** Where a shop sends its receipt and its questions: the console's address, or SUPPORT_EMAIL; and the WhatsApp number. */
export function contactOf(settings: SubscriptionSettings): { email: string | null; whatsapp: string | null } {
  return { email: settings.contactEmail ?? env().SUPPORT_EMAIL ?? null, whatsapp: settings.whatsapp };
}

/** When Khayt's admins last saved the settings (the console's page); null before the first time. */
export async function subscriptionSettingsChangedAt(): Promise<Date | null> {
  const row = await db().subscriptionSettings.findUnique({ where: { id: 1 }, select: { updatedAt: true } });
  return row?.updatedAt ?? null;
}
