'use server';

import { getTranslations } from 'next-intl/server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import type { FormState } from '@/components/forms/state';
import { addEmailAndPassword, changePassword, choosePassword, FRESH_MINUTES, type PasswordChange } from '@/server/auth/accounts';
import { currentSession } from '@/server/auth/session';
import { FormReader } from '@/server/form';
import { clientAddress } from '@/server/request';

async function signedIn() {
  const session = await currentSession();
  if (!session) redirect('/sign-in');
  return session;
}

/** What a password form answers (decision 259); every other device is signed out on success. */
async function answer(form: FormReader, result: PasswordChange, done: 'changed' | 'chosen' | 'added'): Promise<FormState> {
  const t = await getTranslations();
  if (result.ok) {
    revalidatePath('/account');
    return { status: 'success', message: t(`account.password.${done}`) };
  }
  switch (result.reason) {
    case 'wrong':
      form.fail('currentPassword', t('account.password.wrongCurrent'));
      return form.refused();
    case 'tooMany':
      return form.refused(t('auth.errors.tooManyPasswords', { minutes: result.minutes }));
    case 'emailTaken':
      form.fail('email', t('auth.errors.emailTaken'));
      return form.refused();
    case 'notFresh':
      return form.refused(t('account.password.signInAgain', { minutes: FRESH_MINUTES }));
    case 'hasPassword':
    case 'hasEmail':
    case 'noPassword':
      // The page was older than the account: it shows the right form once reloaded.
      revalidatePath('/account');
      return form.refused(t('forms.invalid'));
  }
}

/** A new password, given the current one. */
export async function changePasswordAction(_: FormState, formData: FormData): Promise<FormState> {
  const session = await signedIn();
  const form = await FormReader.from(formData);
  const current = form.password('currentPassword');
  const next = form.newPassword('newPassword', session.email);
  if (!form.ok || !current || !next) return form.refused();
  return answer(form, await changePassword(session, { current, next, address: await clientAddress() }), 'changed');
}

/** A first password, for an account made with Google (a recent sign-in only). */
export async function choosePasswordAction(_: FormState, formData: FormData): Promise<FormState> {
  const session = await signedIn();
  const form = await FormReader.from(formData);
  const next = form.newPassword('newPassword', session.email);
  if (!form.ok || !next) return form.refused();
  return answer(form, await choosePassword(session, next), 'chosen');
}

/** An email address and a password, for an account made with a mobile number (a recent sign-in only). */
export async function addEmailAction(_: FormState, formData: FormData): Promise<FormState> {
  const session = await signedIn();
  const form = await FormReader.from(formData);
  const email = form.email('email', { required: true });
  const password = form.newPassword('newPassword', email);
  if (!form.ok || !email || !password) return form.refused();
  return answer(form, await addEmailAndPassword(session, { email, password }), 'added');
}
