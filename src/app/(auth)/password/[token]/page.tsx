import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { AUTH_LINK } from '@/components/auth/links';
import { ActionForm, FormMessage } from '@/components/forms/ActionForm';
import { PasswordField, SubmitButton } from '@/components/forms/fields';
import { Panel } from '@/components/ui/Panel';
import { PASSWORD, RESET_LINK_MINUTES } from '@/domain/accounts';
import { ltr } from '@/i18n/text';
import { resetAccount } from '@/server/auth/accounts';
import { emailsOn } from '@/server/email';
import { resetPasswordAction } from '../../actions';

export async function generateMetadata(): Promise<Metadata> {
  // A private link: never in a search engine (and its address goes to no other site: next.config.ts).
  const t = await getTranslations('auth.reset');
  return { title: t('title'), description: t('metaDescription'), robots: { index: false, follow: false } };
}

/**
 * A link to choose a new password, from Khayt's team or emailed by Khayt (decisions 259, 265 and
 * 268). Opening it changes nothing; saving the password spends it, signs in, and signs every other
 * device out. A link that no longer works points, with emails on, to asking for a new one.
 */
export default async function NewPasswordPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const [account, t, auth] = await Promise.all([resetAccount(token), getTranslations('auth.reset'), getTranslations('auth')]);
  const hours = RESET_LINK_MINUTES / 60;

  if (!account?.email) {
    const emails = emailsOn();
    return (
      <Panel title={t('closedTitle')} lead={t(emails ? 'closedEmails' : 'closed', { hours })}>
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-line pt-4">
          {emails ? (
            <Link href="/sign-in/forgot" className={AUTH_LINK}>
              {t('again')}
            </Link>
          ) : null}
          <Link href="/sign-in" className={AUTH_LINK}>
            {auth('signIn.title')}
          </Link>
        </div>
      </Panel>
    );
  }

  return (
    <Panel title={t('title')} lead={t('lead', { account: ltr(account.email) })}>
      <ActionForm action={resetPasswordAction} className="flex flex-col gap-4">
        <input type="hidden" name="token" value={token} />
        {/* The account the new password is for, so the browser's password manager saves it under the right address. */}
        <input type="email" name="username" autoComplete="username" value={account.email} readOnly hidden />
        <PasswordField
          name="password"
          label={t('password')}
          hint={auth('signUp.passwordHint', { min: PASSWORD.min })}
          autoComplete="new-password"
          autoFocus
        />
        <FormMessage />
        <SubmitButton className="self-start">{t('submit')}</SubmitButton>
      </ActionForm>
    </Panel>
  );
}
