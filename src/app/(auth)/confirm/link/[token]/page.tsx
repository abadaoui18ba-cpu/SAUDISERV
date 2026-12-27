import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { redirect } from 'next/navigation';
import { ActionForm, FormMessage } from '@/components/forms/ActionForm';
import { PasswordField, SubmitButton } from '@/components/forms/fields';
import { ButtonLink } from '@/components/ui/Button';
import { Panel } from '@/components/ui/Panel';
import { WELCOME_PATH } from '@/domain/accounts';
import { EMAIL_CODE } from '@/domain/email';
import { ltr } from '@/i18n/text';
import { confirmEmailLink, confirmLinkState } from '@/server/auth/emails';
import { currentSession, sessionToConfirm } from '@/server/auth/session';
import { confirmWithPasswordAction } from '../../../actions';

export async function generateMetadata(): Promise<Metadata> {
  // A private link: never in a search engine (and its address goes to no other site: next.config.ts).
  return { title: (await getTranslations('auth.confirm'))('title'), robots: { index: false, follow: false } };
}

type Props = { params: Promise<{ token: string }> };

/**
 * The button in a confirmation email (decisions 301 and 325). In the browser signed in to that
 * account it confirms the address and goes on to the welcome page. In any other, such as the phone's
 * own browser after signing up inside another app, the account's password confirms it and opens the
 * shop there; without the password, the email confirms nothing. The page that waits for the code
 * moves on by itself. A link that no longer works says so, with how to get a new one.
 */
export default async function ConfirmLinkPage({ params }: Props) {
  const { token } = await params;
  const link = await confirmLinkState(token);
  const t = await getTranslations('auth.confirmLink');

  if (link.state !== 'closed') {
    const session = (await sessionToConfirm()) ?? (await currentSession());
    if (session?.userId === link.userId && (await confirmEmailLink(token, link.userId))) redirect(WELCOME_PATH);
  }

  if (link.state !== 'open') {
    const confirmed = link.state === 'confirmed';
    return (
      <Panel title={confirmed ? t('doneTitle') : t('closedTitle')} lead={confirmed ? t('doneLead') : t('closedLead', { minutes: EMAIL_CODE.ttlMinutes })}>
        <ButtonLink href="/sign-in" variant={confirmed ? 'secondary' : 'primary'} className="self-start">
          {t('signIn')}
        </ButtonLink>
      </Panel>
    );
  }

  return (
    <Panel title={t('title')} lead={t('lead', { email: ltr(link.email) })}>
      <ActionForm action={confirmWithPasswordAction} className="flex flex-col gap-4">
        <input type="hidden" name="token" value={token} />
        {/* The address, for password managers: they fill the password beside it. */}
        <input type="email" name="email" autoComplete="username" value={link.email} readOnly hidden />
        <PasswordField name="password" label={t('password')} autoComplete="current-password" autoFocus />
        <FormMessage />
        <SubmitButton className="self-start">{t('submit')}</SubmitButton>
      </ActionForm>
      <p className="m-0 border-t border-line pt-4 text-[13.5px] text-muted">{t('elsewhere')}</p>
      <p className="m-0 text-[13.5px] text-muted">{t('notYou')}</p>
    </Panel>
  );
}
