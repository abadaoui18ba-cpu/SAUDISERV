'use server';

import { getTranslations } from 'next-intl/server';
import { redirect } from 'next/navigation';
import type { FormState } from '@/components/forms/state';
import { countText } from '@/components/leads/text';
import { NOTE_MAX, REASON_MAX } from '@/domain/admin';
import { toLatinDigits } from '@/domain/phone';
import { BANK_TEXT_MAX, checkSettings, EXTRA_DAYS, isPeriod, REFERENCE_MAX, SETTINGS_FIELDS, type SettingsField } from '@/domain/subscription';
import { confirmAccountAddress, disableAccount, emailPasswordLink, enableAccount, signOutEverywhere, type AccountChange } from '@/server/admin/accounts';
import { addShopNote, pauseShop, resumeShop, type ShopChange } from '@/server/admin/shops';
import { addFreeDays, confirmPayment, saveSubscriptionSettings, type SubscriptionChange } from '@/server/admin/subscription';
import { requireAdmin } from '@/server/admins';
import { isUuid } from '@/server/ids';

/*
 * The console's actions (decisions 281 to 285). Each checks, on the server, that the person is one
 * of Khayt's admins (anyone else gets a 404), and the services check every rule again. A change
 * that took goes back to its page, which says so; one that didn't stays on the form, saying why.
 */

const idOf = (data: FormData, name: string): string => {
  const value = data.get(name);
  return typeof value === 'string' && isUuid(value) ? value : '';
};

const typed = (data: FormData, name: string): string => {
  const value = data.get(name);
  return typeof value === 'string' ? value : '';
};

async function shopRefused(result: Extract<ShopChange, { ok: false }>, field: 'reason' | 'body', value: string): Promise<FormState> {
  const t = await getTranslations('admin.errors');
  if (result.reason === 'text') {
    const message =
      result.problem === 'empty' ? t(field === 'reason' ? 'reasonEmpty' : 'noteEmpty') : t('tooLong', { max: countText(field === 'reason' ? REASON_MAX : NOTE_MAX) });
    return { status: 'error', errors: { [field]: message }, values: { [field]: value } };
  }
  return { status: 'error', message: t(result.reason), values: { [field]: value } };
}

/** Pauses a shop, with the reason only Khayt's team sees. */
export async function pauseShopAction(_: FormState, data: FormData): Promise<FormState> {
  const admin = await requireAdmin();
  const shopId = idOf(data, 'shopId');
  const reason = typed(data, 'reason');
  const result = await pauseShop(admin, shopId, reason);
  if (!result.ok) return shopRefused(result, 'reason', reason);
  redirect(`/admin/shops/${shopId}?done=paused`);
}

/** Resumes a paused shop. */
export async function resumeShopAction(_: FormState, data: FormData): Promise<FormState> {
  const admin = await requireAdmin();
  const shopId = idOf(data, 'shopId');
  const result = await resumeShop(admin, shopId);
  if (!result.ok) return shopRefused(result, 'reason', '');
  redirect(`/admin/shops/${shopId}?done=resumed`);
}

/** A note on a shop. */
export async function shopNoteAction(_: FormState, data: FormData): Promise<FormState> {
  const admin = await requireAdmin();
  const shopId = idOf(data, 'shopId');
  const body = typed(data, 'body');
  const result = await addShopNote(admin, shopId, body);
  if (!result.ok) return shopRefused(result, 'body', body);
  redirect(`/admin/shops/${shopId}?done=noted#notes`);
}

const ACCOUNT_INTENTS = {
  disable: { run: disableAccount, done: 'disabled' },
  enable: { run: enableAccount, done: 'enabled' },
  signOut: { run: signOutEverywhere, done: 'signedOut' },
  confirm: { run: confirmAccountAddress, done: 'confirmed' },
  passwordEmail: { run: emailPasswordLink, done: 'emailed' },
} as const;

type Intent = keyof typeof ACCOUNT_INTENTS;
const isIntent = (value: unknown): value is Intent => typeof value === 'string' && Object.hasOwn(ACCOUNT_INTENTS, value);

async function accountRefused(result: Extract<AccountChange, { ok: false }>): Promise<FormState> {
  const t = await getTranslations('admin.errors');
  return { status: 'error', message: result.reason === 'tooMany' ? t('tooMany', { minutes: result.minutes }) : t(result.reason) };
}

/** One of the actions on an account: turn it off or on, sign it out everywhere, confirm its address, email it a password link. */
export async function accountAction(_: FormState, data: FormData): Promise<FormState> {
  const admin = await requireAdmin();
  const userId = idOf(data, 'userId');
  const intent = data.get('intent');
  if (!isIntent(intent)) return accountRefused({ ok: false, reason: 'notAllowed' });
  const { run, done } = ACCOUNT_INTENTS[intent];
  const result = await run(admin, userId);
  if (!result.ok) return accountRefused(result);
  redirect(`/admin/accounts/${userId}?done=${done}`);
}

/* ---------------------------------------------------------------- The subscription (decisions 296 to 298) */

async function planRefused(result: Extract<SubscriptionChange, { ok: false }>, values: Record<string, string>): Promise<FormState> {
  const t = await getTranslations('admin.errors');
  switch (result.reason) {
    case 'days':
      return { status: 'error', errors: { days: t('days', { min: EXTRA_DAYS.min, max: EXTRA_DAYS.max }) }, values };
    case 'reference':
      return { status: 'error', errors: { reference: t('tooLong', { max: countText(REFERENCE_MAX) }) }, values };
    case 'demo':
      return { status: 'error', message: t('demoPlan'), values };
    case 'paid':
      return { status: 'error', message: t('paidRunning'), values };
    case 'notFound':
      return { status: 'error', message: t('notFound'), values };
  }
}

/** A payment the shop's transfer brought: a month or a year, following on from its free days or paid time. */
export async function confirmPaymentAction(_: FormState, data: FormData): Promise<FormState> {
  const admin = await requireAdmin();
  const shopId = idOf(data, 'shopId');
  const period = data.get('period');
  const reference = typed(data, 'reference');
  if (!isPeriod(period)) {
    const t = await getTranslations('admin.errors');
    return { status: 'error', errors: { period: t('period') }, values: { reference } };
  }
  const result = await confirmPayment(admin, shopId, period, reference);
  if (!result.ok) return planRefused(result, { reference, period });
  redirect(`/admin/shops/${shopId}?done=paid#plan`);
}

/** Free days for a shop with no paid time running. */
export async function addFreeDaysAction(_: FormState, data: FormData): Promise<FormState> {
  const admin = await requireAdmin();
  const shopId = idOf(data, 'shopId');
  const typedDays = toLatinDigits(typed(data, 'days')).trim();
  const days = /^\d{1,3}$/.test(typedDays) ? Number(typedDays) : NaN;
  const result = await addFreeDays(admin, shopId, days);
  if (!result.ok) return planRefused(result, { days: typedDays });
  redirect(`/admin/shops/${shopId}?done=daysAdded#plan`);
}

/** Khayt's prices, bank account and contact, as shops see them on their subscription page. */
export async function subscriptionSettingsAction(_: FormState, data: FormData): Promise<FormState> {
  const admin = await requireAdmin();
  const values = Object.fromEntries(SETTINGS_FIELDS.map((field) => [field, typed(data, field)])) as Record<SettingsField, string>;
  const checked = checkSettings(values);
  if (!checked.ok) {
    const t = await getTranslations('admin.errors');
    const errors = Object.fromEntries(
      Object.entries(checked.problems).map(([field, problem]) => [field, problem === 'tooLong' ? t('tooLong', { max: countText(BANK_TEXT_MAX) }) : t(problem)]),
    );
    return { status: 'error', errors, values };
  }
  await saveSubscriptionSettings(admin, checked.settings);
  redirect('/admin/subscription?done=saved');
}
