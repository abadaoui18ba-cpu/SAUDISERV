import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { GoogleButton, OrLine } from '@/components/auth/GoogleButton';
import { AUTH_LINK } from '@/components/auth/links';
import { SignUpForm } from '@/components/auth/SignUpForm';
import { ActionForm, FormMessage } from '@/components/forms/ActionForm';
import { SubmitButton, TextField } from '@/components/forms/fields';
import { Panel } from '@/components/ui/Panel';
import { NAME_MAX } from '@/domain/shop';
import { accountDetails } from '@/server/auth/accounts';
import { googleConfigured } from '@/server/auth/google';
import { confirmFirst } from '@/server/auth/confirm-first';
import { currentSession } from '@/server/auth/session';
import { createShopAction } from '../actions';

export async function generateMetadata(): Promise<Metadata> {
  const session = await currentSession();
  return { title: (await getTranslations('auth'))(session ? 'newShop.title' : 'signUp.title') };
}

/**
 * A new shop. Signed out (decision 254): the account and the shop together, or Google first.
 * Signed in (a new Google account, or someone adding a shop): the shop's name and the owner's.
 */
export default async function SignUpPage() {
  const [session, t] = await Promise.all([currentSession(), getTranslations('auth')]);
  if (!session) await confirmFirst();

  if (session) {
    const account = await accountDetails(session.userId);
    return (
      <Panel title={t('newShop.title')} lead={t('newShop.lead')}>
        <ActionForm action={createShopAction} className="flex flex-col gap-4">
          <TextField name="shopName" label={t('signUp.shopName')} maxLength={NAME_MAX} autoComplete="organization" dir="auto" autoFocus />
          <TextField name="name" label={t('signUp.name')} maxLength={NAME_MAX} autoComplete="name" defaultValue={account.name} />
          <FormMessage />
          <div className="flex flex-wrap items-center gap-3">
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
      {googleConfigured() ? (
        <>
          <OrLine label={t('signIn.or')} />
          <GoogleButton label={t('google.button')} />
        </>
      ) : null}
      <div className="flex flex-wrap items-center gap-x-1 border-t border-line pt-4">
        <span className="text-muted">{t('signUp.haveAccount')}</span>
        <Link href="/sign-in" className={AUTH_LINK}>
          {t('signUp.signIn')}
        </Link>
      </div>
    </Panel>
  );
}
