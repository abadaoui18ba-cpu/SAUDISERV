'use server';

import { getLocale, getTranslations } from 'next-intl/server';
import { redirect } from 'next/navigation';
import type { FormState } from '@/components/forms/state';
import { normalizeSaudiMobile, toLatinDigits } from '@/domain/phone';
import { MAX_SHOPS_PER_PERSON } from '@/domain/shop';
import { cleanCode, SIGN_IN_CODE } from '@/domain/signin';
import { isLocale } from '@/i18n/config';
import { pendingCodeMobile, requestSignInCode, verifySignInCode, type RequestCodeResult } from '@/server/auth/codes';
import { acceptInvitation, declineInvitation, listMemberships } from '@/server/auth/memberships';
import { currentSession, endOtherSessions, endSession, rememberSentCode, sentCodeId, setActiveShop, startSession } from '@/server/auth/session';
import { FormReader } from '@/server/form';
import { isUuid } from '@/server/ids';
import { syncPreferencesAtSignIn } from '@/server/preferences';
import { clientAddress, userAgent } from '@/server/request';
import { createShop } from '@/server/shops';

async function locale() {
  const l = await getLocale();
  return isLocale(l) ? l : 'ar';
}

async function refusedCode(result: Exclude<RequestCodeResult, { ok: true }>): Promise<string> {
  const t = await getTranslations('auth.errors');
  switch (result.reason) {
    case 'wait':
      return t('wait', { seconds: result.seconds });
    case 'tooMany':
      return t('tooMany', { minutes: result.minutes });
    case 'tooManyToday':
      return t('tooManyToday', { hours: result.hours });
    case 'busy':
      return t('busy');
  }
}

/** Step 1: the mobile number. Sends a code and moves on to the code page. */
export async function requestCodeAction(_: FormState, formData: FormData): Promise<FormState> {
  const t = await getTranslations('auth.errors');
  const typed = String(formData.get('mobile') ?? '');
  const mobile = normalizeSaudiMobile(typed);
  const values = { mobile: typed };
  if (!mobile) return { status: 'error', errors: { mobile: t('mobileInvalid') }, values };

  const result = await requestSignInCode({ mobile, address: await clientAddress(), locale: await locale() });
  if (!result.ok) {
    // Back from the code page with the same number: the code already sent still works.
    const pending = await sentCodeId();
    if (result.reason === 'wait' && pending && (await pendingCodeMobile(pending)) === mobile) redirect('/sign-in/code');
    return { status: 'error', errors: { mobile: await refusedCode(result) }, values };
  }
  await rememberSentCode(result.codeId);
  redirect('/sign-in/code');
}

/** Step 2: the code. Signs in, then opens the only shop or the choice of shops. */
export async function verifyCodeAction(_: FormState, formData: FormData): Promise<FormState> {
  const t = await getTranslations('auth.errors');
  const codeId = await sentCodeId();
  if (!codeId) return { status: 'error', message: t('missing') };

  const raw = String(formData.get('code') ?? '');
  const typed = cleanCode(raw, toLatinDigits);
  if (!typed) return { status: 'error', errors: { code: t('codeFormat', { length: SIGN_IN_CODE.length }) }, values: { code: raw } };

  const result = await verifySignInCode(codeId, typed);
  if (!result.ok) {
    const error =
      result.reason === 'wrong'
        ? t('wrong', { tries: result.triesLeft })
        : result.reason === 'missing'
          ? t('missing')
          : t(result.reason);
    return { status: 'error', errors: { code: error } };
  }

  const memberships = await listMemberships({ userId: result.userId, mobile: result.mobile });
  const members = memberships.filter((m) => m.status === 'member');
  const only = members.length === 1 && memberships.length === 1 ? members[0]?.tenantId : undefined;
  await startSession({ userId: result.userId, userAgent: await userAgent(), activeTenantId: only ?? null });
  await syncPreferencesAtSignIn(result.userId);
  redirect(only ? '/' : '/sign-in/shop');
}

/** "Send a new code", from the code page. */
export async function resendCodeAction(_: FormState): Promise<FormState> {
  const t = await getTranslations('auth');
  const codeId = await sentCodeId();
  const mobile = codeId ? await pendingCodeMobile(codeId) : null;
  if (!mobile) return { status: 'error', message: t('errors.missing') };

  const result = await requestSignInCode({ mobile, address: await clientAddress(), locale: await locale() });
  if (!result.ok) return { status: 'error', message: await refusedCode(result) };
  await rememberSentCode(result.codeId);
  return { status: 'success', message: t('code.resent') };
}

async function signedIn() {
  const session = await currentSession();
  if (!session) redirect('/sign-in');
  return session;
}

/** Opens one of the person's shops (checked against their memberships, not the form). */
export async function chooseShopAction(formData: FormData): Promise<void> {
  const session = await signedIn();
  const tenantId = formData.get('tenantId');
  const memberships = await listMemberships({ userId: session.userId, mobile: session.mobile });
  const chosen = memberships.find((m) => m.status === 'member' && m.tenantId === tenantId);
  if (!chosen) redirect('/sign-in/shop');
  await setActiveShop(session.id, chosen.tenantId);
  redirect('/');
}

export async function acceptInvitationAction(_: FormState, formData: FormData): Promise<FormState> {
  const session = await signedIn();
  const tenantId = String(formData.get('tenantId') ?? '');
  const staffId = String(formData.get('staffId') ?? '');
  const joined = await acceptInvitation({ userId: session.userId, mobile: session.mobile }, tenantId, staffId);
  if (!joined) return { status: 'error', message: (await getTranslations('auth.shops'))('joinFailed') };
  await setActiveShop(session.id, tenantId);
  redirect('/');
}

export async function declineInvitationAction(formData: FormData): Promise<void> {
  const session = await signedIn();
  const tenantId = String(formData.get('tenantId') ?? '');
  const staffId = String(formData.get('staffId') ?? '');
  if (isUuid(tenantId) && isUuid(staffId)) {
    await declineInvitation({ userId: session.userId, mobile: session.mobile }, tenantId, staffId);
  }
  redirect('/sign-in/shop');
}

/** Sign-up: the shop, its first branch and the person as owner. */
export async function createShopAction(_: FormState, formData: FormData): Promise<FormState> {
  const session = await signedIn();
  const form = await FormReader.from(formData);
  const shopNameAr = form.text('shopNameAr', { required: true });
  const shopNameEn = form.text('shopNameEn');
  const ownerNameAr = form.text('ownerName', { required: true });
  if (!form.ok || !shopNameAr || !ownerNameAr) return form.refused();

  const created = await createShop({ userId: session.userId, mobile: session.mobile }, { shopNameAr, shopNameEn, ownerNameAr });
  if (!created.ok) {
    if (created.reason === 'webAddress') {
      form.fail(created.field === 'nameAr' ? 'shopNameAr' : 'shopNameEn', (await getTranslations('forms'))('webAddress'));
      return form.refused();
    }
    return form.refused((await getTranslations('auth.errors'))('tooManyShops', { max: MAX_SHOPS_PER_PERSON }));
  }
  await setActiveShop(session.id, created.tenantId);
  redirect('/');
}

/** Signs this device out. */
export async function signOutAction(): Promise<void> {
  await endSession();
  redirect('/sign-in');
}

/** Signs the account out on every other browser and device (a lost or shared phone); this one stays signed in. */
export async function signOutOthersAction(): Promise<void> {
  const session = await currentSession();
  if (!session) redirect('/sign-in');
  await endOtherSessions(session);
  redirect('/account?others=out');
}
