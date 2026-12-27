import type { Metadata } from 'next';
import { getLocale, getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { GoogleChoice } from '@/components/auth/GoogleChoice';
import { AUTH_LINK } from '@/components/auth/links';
import { OwnerMobileField, SignUpForm } from '@/components/auth/SignUpForm';
import { ActionForm, FormMessage } from '@/components/forms/ActionForm';
import { SubmitButton, TextField } from '@/components/forms/fields';
import { GuideLink } from '@/components/guide/GuideLink';
import { Panel } from '@/components/ui/Panel';
import { NAME_MAX } from '@/domain/shop';
import { isLocale } from '@/i18n/config';
import { shareMetadata } from '@/i18n/share';
import { accountDetails } from '@/server/auth/accounts';
import { confirmFirst } from '@/server/auth/confirm-first';
import { listMemberships } from '@/server/auth/memberships';
import { currentSession } from '@/server/auth/session';
import { createShopAction } from '../actions';

export async function generateMetadata(): Promise<Metadata> {
  const [session, t, locale] = await Promise.all([currentSession(), getTranslations(), getLocale()]);
  if (session) return { title: t('auth.newShop.title') };
  // An ad or a post may lead straight here.
  const page = { title: t('auth.signUp.title'), description: t('landing.meta.description') };
  return { ...shareMetadata({ ...page, locale: isLocale(locale) ? locale : 'ar', path: '/sign-up', siteName: t('meta.title') }), ...page };
}

/**
 * A new shop. Signed out (decision 254): the account and the shop together, or Google first.
 * Signed in (a new Google account, or someone adding a shop): the shop's name, the owner's, and
 * their mobile number, filled in when Khayt has it from another shop or from the account.
 */
export default async function SignUpPage() {
  const [session, t] = await Promise.all([currentSession(), getTranslations('auth')]);
  if (!session) await confirmFirst();

  if (session) {
    const [account, shops] = await Promise.all([accountDetails(session.userId), listMemberships({ userId: session.userId })]);
    return (
      <Panel title={t('newShop.title')} lead={t('newShop.lead')}>
        <ActionForm action={createShopAction} className="flex flex-col gap-4">
          <TextField name="shopName" label={t('signUp.shopName')} maxLength={NAME_MAX} autoComplete="organization" dir="auto" autoFocus />
          <TextField name="name" label={t('signUp.name')} maxLength={NAME_MAX} autoComplete="name" defaultValue={account.name} />
          <OwnerMobileField defaultValue={shops.find((s) => s.mobile)?.mobile ?? account.mobile} />
          <FormMessage />
          <div className="flex flex-wrap items-center gap-x-5 gap-y-1">
            <SubmitButton>{t('newShop.submit')}</SubmitButton>
            <Link href="/sign-in/shop" className={AUTH_LINK}>
              {t('newShop.back')}
            </Link>
          </div>
        </ActionForm>
      </Panel>
    );
  }

  return (
    <Panel title={t('signUp.title')} lead={t('signUp.lead')}>
      <SignUpForm autoFocus />
      <GoogleChoice />
      <div className="flex flex-wrap items-center gap-x-3 border-t border-line pt-4">
        <span className="text-muted">{t('signUp.haveAccount')}</span>
        <Link href="/sign-in" className={AUTH_LINK}>
          {t('signUp.signIn')}
        </Link>
      </div>
      <GuideLink says="signUp" chapter="account" className="self-start" />
    </Panel>
  );
}
