'use server';

import { getLocale, getTranslations } from 'next-intl/server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import type { FormState } from '@/components/forms/state';
import { safeNext, WELCOME_PATH } from '@/domain/accounts';
import { EMAIL_CODE } from '@/domain/email';
import { toLatinDigits } from '@/domain/phone';
import { cleanCode } from '@/domain/signin';
import { isLocale } from '@/i18n/config';
import { ltr } from '@/i18n/text';
import { changeAddressToConfirm } from '@/server/auth/accounts';
import { confirmEmailCode, confirmLater, confirmState, isKhaytsTrouble, sendConfirmationCode, type SendCodeResult } from '@/server/auth/emails';
import { sessionToConfirm } from '@/server/auth/session';
import { FormReader } from '@/server/form';
import { clientAddress } from '@/server/request';

/*
 * The confirmation page's actions (decision 267): each needs a session whose account must still
 * confirm its address. Any other (confirmed meanwhile, or signed out) goes where it was going.
 */

/** Where the person goes once the address is confirmed: the invitation they came from, or the welcome page, which sends on whoever it isn't for. */
const onward = (formData: FormData) => safeNext(formData.get('next')) ?? WELCOME_PATH;

async function pending(formData: FormData) {
  const session = await sessionToConfirm();
  if (!session) redirect(onward(formData));
  return session;
}

async function locale() {
  const l = await getLocale();
  return isLocale(l) ? l : 'ar';
}

/** Why a code wasn't emailed, as the page says it. */
async function codeRefusal(result: Exclude<SendCodeResult, { ok: true }>): Promise<string> {
  const t = await getTranslations('auth.errors');
  switch (result.reason) {
    case 'wait':
      return t('wait', { seconds: result.seconds });
    case 'tooMany':
      return t('emailTooMany', { minutes: result.minutes });
    case 'tooManyToday':
      return t('emailTooManyToday', { hours: result.hours });
    case 'busy':
      return t('emailBusy');
    case 'badAddress':
      return t('emailBadAddress');
    case 'failed':
    case 'confirmed':
      return t('emailFailed');
  }
}

/** The code from the email: confirms the address, then opens where the person was going. */
export async function confirmEmailAction(_: FormState, formData: FormData): Promise<FormState> {
  const session = await pending(formData);
  const t = await getTranslations('auth.errors');
  const raw = String(formData.get('code') ?? '');
  const typed = cleanCode(raw, toLatinDigits);
  if (!typed) return { status: 'error', errors: { code: t('codeFormat', { length: EMAIL_CODE.length }) }, values: { code: raw } };

  const result = await confirmEmailCode(session.userId, typed);
  if (!result.ok) {
    const error = result.reason === 'wrong' ? t('wrong', { tries: result.triesLeft }) : result.reason === 'missing' ? t('codeFirst') : t(result.reason);
    return { status: 'error', errors: { code: error } };
  }
  redirect(onward(formData));
}

/** "Send the code", or "Send a new code". The first code changes the page, whose lead says where it went; a new one is said here. */
export async function sendEmailCodeAction(_: FormState, formData: FormData): Promise<FormState> {
  const session = await pending(formData);
  const before = await confirmState(session.userId);
  const result = await sendConfirmationCode({ userId: session.userId, address: await clientAddress(), locale: await locale() });
  if (result.ok) {
    revalidatePath('/confirm');
    return { status: 'success', message: before?.codeEndsAt ? (await getTranslations('auth.confirm'))('sent') : undefined };
  }
  if (result.reason === 'confirmed') redirect(onward(formData));
  // Khayt couldn't send it: the person goes on, and confirms another day (decision 327).
  if (isKhaytsTrouble(result)) {
    await confirmLater(session.userId);
    redirect(onward(formData));
  }
  return { status: 'error', message: await codeRefusal(result) };
}

/** A mistyped address corrected, with the account's password; a code goes to the new one. */
export async function changeEmailAction(_: FormState, formData: FormData): Promise<FormState> {
  const session = await pending(formData);
  const t = await getTranslations();
  const form = await FormReader.from(formData);
  const email = form.email('email', { required: true, isNew: true });
  const password = form.password('password');
  if (!form.ok || !email || !password) return form.refused();

  const address = await clientAddress();
  const changed = await changeAddressToConfirm(session.userId, { email, password, address });
  if (!changed.ok) {
    switch (changed.reason) {
      case 'wrong':
        form.fail('password', t('account.password.wrongCurrent'));
        return form.refused();
      case 'tooMany':
        return form.refused(t('auth.errors.tooManyPasswords', { minutes: changed.minutes }));
      case 'tooManyAddresses':
        return form.refused(t('auth.errors.emailTooMany', { minutes: changed.minutes }));
      case 'same':
        form.fail('email', t('auth.errors.sameEmail'));
        return form.refused();
      case 'emailTaken':
        form.fail('email', t('auth.errors.emailTaken'));
        return form.refused();
      case 'confirmed':
      case 'noPassword':
        redirect(onward(formData));
    }
  }
  revalidatePath('/confirm');
  const sent = await sendConfirmationCode({ userId: session.userId, address, locale: await locale() });
  if (isKhaytsTrouble(sent)) {
    await confirmLater(session.userId);
    redirect(onward(formData));
  }
  if (!sent.ok) return { status: 'error', message: await codeRefusal(sent) };
  return { status: 'success', message: t('auth.confirm.changed', { email: ltr(email) }) };
}
