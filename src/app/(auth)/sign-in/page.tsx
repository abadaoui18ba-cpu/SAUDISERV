import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { GoogleButton, OrLine } from '@/components/auth/GoogleButton';
import { AUTH_LINK } from '@/components/auth/links';
import { EmailField } from '@/components/auth/SignUpForm';
import { ActionForm, FormMessage } from '@/components/forms/ActionForm';
import { PasswordField, SubmitButton } from '@/components/forms/fields';
import { Note } from '@/components/ui/Note';
import { Panel } from '@/components/ui/Panel';
import { safeNext } from '@/domain/accounts';
import { googleConfigured } from '@/server/auth/google';
import { confirmFirst } from '@/server/auth/confirm-first';
import { currentSession } from '@/server/auth/session';
import { signInAction } from '../actions';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('auth.signIn'))('title') };
}

/** Why Google sent the person back here (src/app/api/auth/google/callback/route.ts). */
const GOOGLE_REFUSALS = ['failed', 'cancelled', 'unverified', 'taken'] as const;

type Props = { searchParams: Promise<{ next?: string | string[]; google?: string | string[] }> };

/**
 * Signing in (decision 254): an email address and a password, or Google. `next`: the invitation
 * page that sent the person here. The mobile-number sign-in is linked only in development, where
 * its texts reach the outbox (decision 256).
 */
export default async function SignInPage({ searchParams }: Props) {
  const search = await searchParams;
  const next = safeNext(search.next);
  if (await currentSession()) redirect(next ?? '/');
  await confirmFirst(next);
  const t = await getTranslations('auth');
  const refused = GOOGLE_REFUSALS.find((r) => r === search.google);

  return (
    <Panel title={t('signIn.title')} lead={next ? t('signIn.invited') : t('signIn.lead')}>
      {refused ? (
        <Note tone="bad">
          <span role="alert">{t(`google.${refused}`)}</span>
        </Note>
      ) : null}
      <ActionForm action={signInAction} className="flex flex-col gap-4">
        {next ? <input type="hidden" name="next" value={next} /> : null}
        <EmailField label={t('signIn.email')} autoFocus />
        <PasswordField name="password" label={t('signIn.password')} autoComplete="current-password" />
        <FormMessage />
        <div className="flex flex-wrap items-center gap-3">
          <SubmitButton>{t('signIn.submit')}</SubmitButton>
          <Link href="/sign-in/forgot" className={AUTH_LINK}>
            {t('signIn.forgot')}
          </Link>
        </div>
      </ActionForm>
      {googleConfigured() ? (
        <>
          <OrLine label={t('signIn.or')} />
          <GoogleButton label={t('google.button')} next={next} />
        </>
      ) : null}
      <div className="flex flex-wrap items-center gap-x-1 border-t border-line pt-4">
        {next ? (
          <Link href={next} className={AUTH_LINK}>
            {t('join.create')}
          </Link>
        ) : (
          <>
            <span className="text-muted">{t('signIn.newShop')}</span>
            <Link href="/sign-up" className={AUTH_LINK}>
              {t('signIn.signUp')}
            </Link>
          </>
        )}
        {process.env.NODE_ENV === 'production' ? null : (
          <Link href="/sign-in/mobile" className={`${AUTH_LINK} ms-auto`}>
            {t('signIn.withMobile')}
          </Link>
        )}
      </div>
    </Panel>
  );
}
