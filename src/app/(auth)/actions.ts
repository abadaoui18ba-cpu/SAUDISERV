'use server';

import { getLocale, getTranslations } from 'next-intl/server';
import { redirect } from 'next/navigation';
import type { FormState } from '@/components/forms/state';
import { INVITE_DAYS, PASSWORD, RESET_LINK_MINUTES, safeNext, WELCOME_PATH } from '@/domain/accounts';
import { confirmPath, EMAIL_CODE } from '@/domain/email';
import { normalizeSaudiMobile, toLatinDigits } from '@/domain/phone';
import { MAX_SHOPS_PER_PERSON, NAME_MAX } from '@/domain/shop';
import { cleanCode, SIGN_IN_CODE } from '@/domain/signin';
import { isLocale } from '@/i18n/config';
import { accountIsOff, createPasswordAccount, resetAccount, resetPassword, signInWithPassword, type NewAccountResult } from '@/server/auth/accounts';
import { pendingCodeMobile, requestSignInCode, verifySignInCode, type RequestCodeResult } from '@/server/auth/codes';
import { accountMustConfirm, confirmEmailLink, confirmLater, confirmLinkState, isKhaytsTrouble, requestPasswordEmail, sendConfirmationCode } from '@/server/auth/emails';
import { listMemberships } from '@/server/auth/memberships';
import { currentSession, endOtherSessions, endSession, rememberSentCode, sentCodeId, sessionToConfirm, setActiveShop, startSession } from '@/server/auth/session';
import { emailsOn } from '@/server/email';
import { FormReader } from '@/server/form';
import { syncPreferencesAtSignIn } from '@/server/preferences';
import { textsOn } from '@/server/provider';
import { clientAddress, userAgent } from '@/server/request';
import { createShop, webAddressIn } from '@/server/shops';
import { invitationByToken, joinWithInvitation } from '@/server/team';

async function locale() {
  const l = await getLocale();
  return isLocale(l) ? l : 'ar';
}

/**
 * Signs this browser in to a verified account, then opens: the invitation page it came from, the
 * shop it just made or joined, its only shop (unless paused), or the choice of shops. An account
 * whose address must be confirmed first (decision 267) gets its code, unless one still works, and
 * the confirmation page, which then goes on to the same place. An account Khayt's team turned off
 * gets no session, only the page that says so (decision 282). `welcome`: open on the new shop's
 * welcome page, which sends anyone it isn't for to the same places.
 */
async function enter(userId: string, to: { next?: string | null; tenantId?: string | null; welcome?: boolean } = {}): Promise<never> {
  if (await accountIsOff(userId)) redirect('/sign-in/off');
  let tenantId = to.tenantId ?? null;
  if (!tenantId && !to.next) {
    const memberships = await listMemberships({ userId });
    tenantId = memberships.length === 1 && !memberships[0]?.paused ? (memberships[0]?.tenantId ?? null) : null;
  }
  await startSession({ userId, userAgent: await userAgent(), activeTenantId: tenantId });
  await syncPreferencesAtSignIn(userId);
  if (await accountMustConfirm(userId)) {
    const sent = await sendConfirmationCode({ userId, address: await clientAddress(), locale: await locale(), unlessLive: true });
    // What happened is shown on the page: the code it says went, or a button to send one. A code
    // Khayt itself couldn't send keeps nobody waiting: they go on, and confirm another day.
    if (!isKhaytsTrouble(sent)) redirect(confirmPath(to.next));
    await confirmLater(userId);
  }
  redirect(to.next ?? (tenantId ? (to.welcome ? WELCOME_PATH : '/') : '/sign-in/shop'));
}

/** Any session on this browser, whether or not its account has an address to confirm. */
async function signedInAtAll(): Promise<boolean> {
  return Boolean((await currentSession()) ?? (await sessionToConfirm()));
}

/* ---------------------------------------------------------------- Email address and password */

/** Why a new account wasn't made, on the form. `signIn`: where the person signs in instead. */
async function refusedAccount(form: FormReader, result: Exclude<NewAccountResult, { ok: true }>, signIn: string): Promise<FormState> {
  const t = await getTranslations('auth.errors');
  switch (result.reason) {
    case 'emailTaken':
      form.fail('email', t('emailTaken'));
      return { ...form.refused(t('emailTaken')), link: { href: signIn, label: t('signInInstead') } };
    case 'tooMany':
      return form.refused(t('tooManyAccounts', { minutes: result.minutes }));
    case 'busy':
      return form.refused(t('busyAccounts'));
  }
}

/**
 * The mobile number typed on a form that makes a shop (decision 376). A page opened before the
 * update that added it has no such field, and its form goes through all the same (decision 370):
 * that shop has no number until its owner adds one, as those made before.
 */
function ownerMobile(form: FormReader, formData: FormData): string | null {
  return form.mobile('mobile', { required: formData.has('mobile') });
}

/**
 * Sign-up (decision 254): the owner's full name, the shop's name, an email address and a
 * password make the account, the shop with its first branch and its 3 free days (decision 293),
 * and the owner's place in it. The mobile number is only kept there, for Khayt's team to reach
 * them (decision 376): nothing is sent to it.
 */
export async function signUpAction(_: FormState, formData: FormData): Promise<FormState> {
  if (await signedInAtAll()) redirect('/sign-up');
  const form = await FormReader.from(formData);
  const name = form.text('name', { required: true, max: NAME_MAX, noLink: true });
  const shopName = form.text('shopName', { required: true });
  const mobile = ownerMobile(form, formData);
  const email = form.email('email', { required: true, isNew: true });
  const password = form.newPassword('password', email);
  // Checked before the account is made, so a refused name doesn't leave an account without a shop.
  if (shopName && webAddressIn(shopName, null)) form.fail('shopName', (await getTranslations('forms'))('webAddress'));
  if (!form.ok || !name || !shopName || !email || !password) return form.refused();

  const created = await createPasswordAccount({ name, email, password, address: await clientAddress() });
  if (!created.ok) return refusedAccount(form, created, '/sign-in');
  const shop = await createShop({ userId: created.userId }, { shopNameAr: shopName, shopNameEn: null, ownerNameAr: name, ownerMobile: mobile });
  // The new shop opens on its welcome page (decision 300), once the address is confirmed when emails are on.
  return enter(created.userId, shop.ok ? { tenantId: shop.tenantId, next: WELCOME_PATH } : {});
}

/** Sign-in with an email address and a password. `next`: the invitation page that asked for it. */
export async function signInAction(_: FormState, formData: FormData): Promise<FormState> {
  const t = await getTranslations('auth.errors');
  const form = await FormReader.from(formData);
  const next = safeNext(form.raw('next'));
  const email = form.email('email', { required: true });
  const password = form.password('password');
  if (!form.ok || !email || !password) return form.refused();
  // Longer than any password Khayt accepts: wrong, without the work of checking it.
  if (password.length > PASSWORD.max * 4) return form.refused(t('wrongPassword'));

  const result = await signInWithPassword({ email, password, address: await clientAddress() });
  if (!result.ok) return form.refused(result.reason === 'tooMany' ? t('tooManyPasswords', { minutes: result.minutes }) : t('wrongPassword'));
  return enter(result.userId, { next });
}

/**
 * The confirmation email's button in a browser that isn't signed in to the account (decision 325):
 * the account's password, counted as any sign-in, signs in here and confirms the address.
 */
export async function confirmWithPasswordAction(_: FormState, formData: FormData): Promise<FormState> {
  const t = await getTranslations('auth');
  const form = await FormReader.from(formData);
  const closed = () => form.refused(t('confirmLink.closedLead', { minutes: EMAIL_CODE.ttlMinutes }));
  const token = form.raw('token');
  const link = await confirmLinkState(token);
  if (link.state === 'closed') return closed();
  const password = form.password('password');
  if (!form.ok || !password) return form.refused();

  const wrong = () => ({ ...form.refused(t('confirmLink.wrong')), link: { href: '/sign-in/forgot', label: t('signIn.forgot') } });
  if (password.length > PASSWORD.max * 4) return wrong();
  const result = await signInWithPassword({ email: link.email, password, address: await clientAddress() });
  if (!result.ok) return result.reason === 'tooMany' ? form.refused(t('errors.tooManyPasswords', { minutes: result.minutes })) : wrong();
  if (!(await confirmEmailLink(token, result.userId))) return closed();
  return enter(result.userId, { welcome: true });
}

/** The invitation page a form names, when its token has the right form. */
function joinPage(formData: FormData): { token: string; page: string } | null {
  const token = String(formData.get('token') ?? '');
  const page = safeNext(`/join/${token}`);
  return page ? { token, page } : null;
}

/** Joins the shop an invitation link invites to, with the account signed in. */
export async function joinAction(_: FormState, formData: FormData): Promise<FormState> {
  const t = await getTranslations('auth.join');
  const link = joinPage(formData);
  if (!link) return { status: 'error', message: t('closed', { days: INVITE_DAYS }) };
  const session = await currentSession();
  if (!session) redirect(link.page);

  const joined = await joinWithInvitation(link.token, session.userId);
  if (!joined.ok) {
    return joined.reason === 'alreadyMember'
      ? { status: 'error', message: t('alreadyMember'), link: { href: '/sign-in/shop', label: t('openShops') } }
      : { status: 'error', message: t('closed', { days: INVITE_DAYS }) };
  }
  await setActiveShop(session.id, joined.tenantId);
  redirect('/');
}

/** An invitation's page, signed out: a new account (name, email address, password) that joins the shop. */
export async function joinSignUpAction(_: FormState, formData: FormData): Promise<FormState> {
  const t = await getTranslations('auth.join');
  const form = await FormReader.from(formData);
  const link = joinPage(formData);
  if (!link) return form.refused(t('closed', { days: INVITE_DAYS }));
  if (await signedInAtAll()) redirect(link.page);
  const name = form.text('name', { required: true, max: NAME_MAX, noLink: true });
  const email = form.email('email', { required: true, isNew: true });
  const password = form.newPassword('password', email);
  if (!form.ok || !name || !email || !password) return form.refused();
  // A link that closed while the form was open doesn't leave an account behind.
  if (!(await invitationByToken(link.token))) return form.refused(t('closed', { days: INVITE_DAYS }));

  const created = await createPasswordAccount({ name, email, password, address: await clientAddress() });
  if (!created.ok) return refusedAccount(form, created, `/sign-in?${new URLSearchParams({ next: link.page }).toString()}`);
  const joined = await joinWithInvitation(link.token, created.userId);
  return enter(created.userId, { tenantId: joined.ok ? joined.tenantId : null });
}

/**
 * A new password from a link Khayt's team made or Khayt emailed (decisions 259 and 268): it signs
 * in, and every other device out.
 */
export async function resetPasswordAction(_: FormState, formData: FormData): Promise<FormState> {
  const t = await getTranslations('auth.reset');
  const form = await FormReader.from(formData);
  const closed = () => form.refused(t(emailsOn() ? 'closedEmails' : 'closed', { hours: RESET_LINK_MINUTES / 60 }));
  const token = form.raw('token');
  const account = await resetAccount(token);
  if (!account) return closed();
  const password = form.newPassword('password', account.email);
  if (!form.ok || !password) return form.refused();

  const done = await resetPassword(token, password);
  if (!done) return closed();
  return enter(done.userId);
}

/**
 * Forgot your password, with emails on (decision 268): emails the address a link, if an account
 * has it. The answer is the same either way.
 */
export async function forgotPasswordAction(_: FormState, formData: FormData): Promise<FormState> {
  const t = await getTranslations();
  const form = await FormReader.from(formData);
  const email = form.email('email', { required: true });
  if (!form.ok || !email) return form.refused();

  const result = await requestPasswordEmail({ email, address: await clientAddress(), locale: await locale() });
  if (!result.ok) {
    switch (result.reason) {
      case 'tooMany':
        return form.refused(
          result.minutes > 60 ? t('auth.forgot.tooManyToday', { hours: Math.ceil(result.minutes / 60) }) : t('auth.forgot.tooMany', { minutes: result.minutes }),
        );
      case 'busy':
        return form.refused(t('auth.errors.emailBusy'));
      case 'failed':
        return form.refused(t('auth.errors.emailFailed'));
      case 'off':
        redirect('/sign-in/forgot');
    }
  }
  return { status: 'success', message: t('auth.forgot.sent', { hours: RESET_LINK_MINUTES / 60 }), values: { email } };
}

/* ---------------------------------------------------------------- Mobile number and code */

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

/** Step 1: the mobile number. Sends a code and moves on to the code page. Like the steps after it, closed while no provider sends texts. */
export async function requestCodeAction(_: FormState, formData: FormData): Promise<FormState> {
  if (!textsOn()) redirect('/sign-in');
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
  if (!textsOn()) redirect('/sign-in');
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
  return enter(result.userId);
}

/** "Send a new code", from the code page. */
export async function resendCodeAction(_: FormState): Promise<FormState> {
  if (!textsOn()) redirect('/sign-in');
  const t = await getTranslations('auth');
  const codeId = await sentCodeId();
  const mobile = codeId ? await pendingCodeMobile(codeId) : null;
  if (!mobile) return { status: 'error', message: t('errors.missing') };

  const result = await requestSignInCode({ mobile, address: await clientAddress(), locale: await locale() });
  if (!result.ok) return { status: 'error', message: await refusedCode(result) };
  await rememberSentCode(result.codeId);
  return { status: 'success', message: t('code.resent') };
}

/* ---------------------------------------------------------------- Shops and signing out */

async function signedIn() {
  const session = await currentSession();
  if (!session) redirect('/sign-in');
  return session;
}

/** Opens one of the person's shops (checked against their memberships, not the form), unless Khayt's team paused it. */
export async function chooseShopAction(formData: FormData): Promise<void> {
  const session = await signedIn();
  const tenantId = formData.get('tenantId');
  const memberships = await listMemberships({ userId: session.userId });
  const chosen = memberships.find((m) => m.tenantId === tenantId);
  if (!chosen || chosen.paused) redirect('/sign-in/shop');
  await setActiveShop(session.id, chosen.tenantId);
  redirect('/');
}

/**
 * A shop for an account that is signed in (one made with Google, or a person adding a shop): its
 * name, its first branch, its 3 free days, and the person as its owner, with their mobile number
 * (decision 376). It opens on its welcome page (decision 300). The English name waits in Setup.
 */
export async function createShopAction(_: FormState, formData: FormData): Promise<FormState> {
  const session = await signedIn();
  const form = await FormReader.from(formData);
  const shopName = form.text('shopName', { required: true });
  const name = form.text('name', { required: true, max: NAME_MAX, noLink: true });
  const mobile = ownerMobile(form, formData);
  if (!form.ok || !shopName || !name) return form.refused();

  const created = await createShop({ userId: session.userId }, { shopNameAr: shopName, shopNameEn: null, ownerNameAr: name, ownerMobile: mobile });
  if (!created.ok) {
    if (created.reason === 'webAddress') {
      form.fail('shopName', (await getTranslations('forms'))('webAddress'));
      return form.refused();
    }
    return form.refused((await getTranslations('auth.errors'))('tooManyShops', { max: MAX_SHOPS_PER_PERSON }));
  }
  await setActiveShop(session.id, created.tenantId);
  redirect(WELCOME_PATH);
}

/** Signs this device out, then opens the sign-in page, or the invitation page it was on. */
export async function signOutAction(formData?: FormData): Promise<void> {
  await endSession();
  redirect(safeNext(formData?.get('next')) ?? '/sign-in');
}

/** Signs the account out on every other browser and device (a lost or shared phone); this one stays signed in. */
export async function signOutOthersAction(): Promise<void> {
  const session = await currentSession();
  if (!session) redirect('/sign-in');
  await endOtherSessions(session);
  redirect('/account?others=out');
}
