'use server';

import { getTranslations } from 'next-intl/server';
import { redirect } from 'next/navigation';
import type { FormState } from '@/components/forms/state';
import { countText } from '@/components/leads/text';
import { NOTE_MAX, REASON_MAX } from '@/domain/admin';
import { confirmAccountAddress, disableAccount, emailPasswordLink, enableAccount, signOutEverywhere, type AccountChange } from '@/server/admin/accounts';
import { addShopNote, pauseShop, resumeShop, type ShopChange } from '@/server/admin/shops';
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
