'use server';

import { getLocale, getTranslations } from 'next-intl/server';
import { redirect } from 'next/navigation';
import type { FormState } from '@/components/forms/state';
import { countText } from '@/components/leads/text';
import { formatDate, formatMoney } from '@/i18n/format';
import { isolate, localName } from '@/i18n/text';
import { NOTE_MAX, REASON_MAX } from '@/domain/admin';
import { MODULES } from '@/domain/modules';
import { checkPack, EXTRA_ITEMS, PACK_FIELDS, type ExtraItem, type PackField } from '@/domain/packs';
import { toLatinDigits } from '@/domain/phone';
import { BANK_TEXT_MAX, checkSettings, EXTRA_DAYS, isPeriod, REFERENCE_MAX, SETTINGS_FIELDS, type SettingsField } from '@/domain/subscription';
import { confirmAccountAddress, disableAccount, emailPasswordLink, enableAccount, signOutEverywhere, type AccountChange } from '@/server/admin/accounts';
import { addShopNote, pauseShop, resumeShop, shopOpen, type ShopChange } from '@/server/admin/shops';
import {
  addFreeDays,
  changePlan,
  confirmPayment,
  retirePack,
  savePack,
  saveSubscriptionSettings,
  type PlanChoice,
  type PlanRefusal,
  type SubscriptionChange,
} from '@/server/admin/subscription';
import { requireAdmin } from '@/server/admins';
import { sendOf } from '@/server/form';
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

/** Saved the first time it was sent, for want of an answer, and changed before it was sent again (decision 347): the shop's page says what was saved. */
async function changedSince(shopId: string, values: Record<string, string>): Promise<FormState> {
  const t = await getTranslations('forms');
  return { status: 'error', message: t('savedBefore'), values, link: { href: `/admin/shops/${shopId}`, label: t('seeSaved') } };
}

async function planRefused(result: Extract<SubscriptionChange, { ok: false }>, values: Record<string, string>): Promise<FormState> {
  const t = await getTranslations('admin.errors');
  switch (result.reason) {
    case 'days':
      return { status: 'error', errors: { days: t('days', { min: EXTRA_DAYS.min, max: EXTRA_DAYS.max }) }, values };
    case 'demo':
      return { status: 'error', message: t('demoPlan'), values };
    case 'paid':
      return { status: 'error', message: t('paidRunning'), values };
    case 'notFound':
      return { status: 'error', message: t('notFound'), values };
    case 'savedBefore':
      return changedSince(values.shopId ?? '', values);
  }
}

/** Why a payment or a plan change was refused, on its field when it has one. */
async function packRefused(result: PlanRefusal, values: Record<string, string>): Promise<FormState> {
  const [t, items, count] = await Promise.all([getTranslations('admin.errors'), getTranslations('packs.items'), getTranslations('packs.count')]);
  switch (result.reason) {
    case 'reference':
      return { status: 'error', errors: { reference: t('tooLong', { max: countText(REFERENCE_MAX) }) }, values };
    case 'referenceUsed': {
      const locale = await getLocale();
      const { at, shop, sameShop, amount } = result.used;
      const said = {
        where: sameShop ? 'same' : shop ? 'other' : 'gone',
        shop: shop ? isolate(localName(locale, shop.nameAr, shop.nameEn)) : '',
        date: formatDate(at, locale),
        priced: amount === null ? 'no' : 'yes',
        amount: amount === null ? '' : formatMoney(amount, locale),
      };
      // The box "It's another transfer" then shows under the reference (TransferReference).
      return { status: 'error', errors: { reference: t('referenceUsed', said) }, values: { ...values, usedReference: result.key } };
    }
    case 'savedBefore':
      return changedSince(values.shopId ?? '', values);
    case 'pack':
      return { status: 'error', errors: { packId: t('pack') }, values };
    case 'numbers':
      return {
        status: 'error',
        errors: Object.fromEntries(Object.entries(result.problems).map(([item, p]) => [item, t('numbers', { item: items(item as ExtraItem), min: p.min })])),
        values,
      };
    case 'over': {
      const counts = await shopOpen(values.shopId ?? '');
      const list = result.items.map((item) => count(item, { count: counts?.[item] ?? 0 }));
      return { status: 'error', message: t('over', { items: new Intl.ListFormat(await getLocale(), { type: 'conjunction' }).format(list) }), values };
    }
    case 'demo':
      return { status: 'error', message: t('demoPlan'), values };
    case 'notPaid':
      return { status: 'error', message: t('notPaid'), values };
    case 'notFound':
      return { status: 'error', message: t('notFound'), values };
  }
}

/** The plan and numbers a form chose: the plan's id, and the numbers as typed. */
function planChoiceOf(data: FormData): { choice: PlanChoice; values: Record<string, string> } {
  const numbers = Object.fromEntries(EXTRA_ITEMS.map((item) => [item, typed(data, item)])) as Record<ExtraItem, string>;
  const packId = typed(data, 'packId');
  return { choice: { packId, numbers }, values: { packId, ...numbers } };
}

/** A payment the shop's transfer brought (decision 315): on a plan and its numbers, for a month or a year, following on from its free days or paid time. */
export async function confirmPaymentAction(_: FormState, data: FormData): Promise<FormState> {
  const admin = await requireAdmin();
  const shopId = idOf(data, 'shopId');
  const period = data.get('period');
  const reference = typed(data, 'reference');
  const { choice, values } = planChoiceOf(data);
  if (!isPeriod(period)) {
    const t = await getTranslations('admin.errors');
    return { status: 'error', errors: { period: t('period') }, values: { ...values, reference } };
  }
  const result = await confirmPayment(admin, shopId, period, choice, reference, new Date(), { send: sendOf(data), otherTransfer: typed(data, 'otherTransfer') });
  if (!result.ok) return packRefused(result, { ...values, shopId, reference, period });
  redirect(`/admin/shops/${shopId}?done=paid#plan`);
}

/** Another plan, or other numbers, for a shop whose paid time runs (decision 316). */
export async function changePlanAction(_: FormState, data: FormData): Promise<FormState> {
  const admin = await requireAdmin();
  const shopId = idOf(data, 'shopId');
  const reference = typed(data, 'reference');
  const { choice, values } = planChoiceOf(data);
  const result = await changePlan(admin, shopId, choice, reference, new Date(), { send: sendOf(data), otherTransfer: typed(data, 'otherTransfer') });
  if (!result.ok) return packRefused(result, { ...values, shopId, reference });
  redirect(`/admin/shops/${shopId}?done=planChanged#plan`);
}

/** Free days for a shop with no paid time running. */
export async function addFreeDaysAction(_: FormState, data: FormData): Promise<FormState> {
  const admin = await requireAdmin();
  const shopId = idOf(data, 'shopId');
  const typedDays = toLatinDigits(typed(data, 'days')).trim();
  const days = /^\d{1,3}$/.test(typedDays) ? Number(typedDays) : NaN;
  const result = await addFreeDays(admin, shopId, days, new Date(), sendOf(data));
  if (!result.ok) return planRefused(result, { shopId, days: typedDays });
  redirect(`/admin/shops/${shopId}?done=daysAdded#plan`);
}

/** Khayt's bank account and contact, as shops see them on their subscription page. */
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
  redirect('/admin/subscription?done=saved#details');
}

/** A plan made (id null) or changed (decisions 312 to 314), from the console's plan form. */
export async function savePackAction(id: string | null, _: FormState, data: FormData): Promise<FormState> {
  const admin = await requireAdmin();
  const values = Object.fromEntries(PACK_FIELDS.map((field) => [field, typed(data, field)])) as Record<PackField, string>;
  const shown = data.get('shown') === 'on';
  const sections = MODULES.filter((m) => data.get(`section-${m}`) === 'on');
  const checked = checkPack(values, shown, sections);
  if (!checked.ok) {
    const t = await getTranslations('admin.packs.errors');
    const errors = Object.fromEntries(
      Object.entries(checked.problems).map(([field, p]) => [
        field,
        p.problem === 'tooLong' ? t('tooLong', { max: countText(p.max ?? 0) }) : p.problem === 'number' ? t('number', { min: p.min ?? 0, max: countText(p.max ?? 0) }) : t(p.problem),
      ]),
    );
    return { status: 'error', errors, values: { ...values, shown: shown ? 'on' : '', ...Object.fromEntries(sections.map((m) => [`section-${m}`, 'on'])) } };
  }
  const result = await savePack(admin, id, checked.pack);
  if (!result.ok) return { status: 'error', message: (await getTranslations('admin.packs.errors'))('notFound'), values };
  redirect(`/admin/subscription/plans/${result.id}?done=planSaved`);
}

/** A plan retired, or brought back (decision 314). */
export async function retirePackAction(id: string, retire: boolean): Promise<void> {
  const admin = await requireAdmin();
  await retirePack(admin, id, retire);
  redirect(`/admin/subscription/plans/${id}?done=${retire ? 'retired' : 'restored'}`);
}
