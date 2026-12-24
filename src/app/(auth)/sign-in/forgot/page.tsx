import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { AUTH_LINK } from '@/components/auth/links';
import { EmailField } from '@/components/auth/SignUpForm';
import { WriteToUs } from '@/components/brand/WriteToUs';
import { ActionForm, FormMessage } from '@/components/forms/ActionForm';
import { SubmitButton } from '@/components/forms/fields';
import { Panel } from '@/components/ui/Panel';
import { RESET_LINK_MINUTES } from '@/domain/accounts';
import { googleConfigured } from '@/server/auth/google';
import { emailsOn } from '@/server/email';
import { forgotPasswordAction } from '../../actions';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('auth.forgot'))('title') };
}

/**
 * Forgot your password? With emails on (decision 268), the account's address and a button that
 * emails it a link. With emails off (decision 259), how to ask Khayt's team for a link
 * (`pnpm account reset-link`), without a word about emails (decision 373). Both say where to
 * write (decision 364).
 */
export default async function ForgotPasswordPage() {
  const [t, auth] = await Promise.all([getTranslations('auth.forgot'), getTranslations('auth')]);
  const back = (
    <div className="border-t border-line pt-4">
      <Link href="/sign-in" className={AUTH_LINK}>
        {t('back')}
      </Link>
    </div>
  );
  const google = googleConfigured() ? <p className="m-0 text-muted">{t('google')}</p> : null;

  if (emailsOn()) {
    return (
      <Panel title={t('title')} lead={t('emailLead')}>
        <ActionForm action={forgotPasswordAction} className="flex flex-col gap-4">
          <EmailField label={auth('signIn.email')} autoFocus />
          <FormMessage />
          <SubmitButton className="self-start">{t('submit')}</SubmitButton>
        </ActionForm>
        <WriteToUs about="forgot" lead={t('stuck')} />
        {google}
        {back}
      </Panel>
    );
  }

  return (
    <Panel title={t('title')} lead={t('lead')}>
      <p className="m-0">{t('how', { hours: RESET_LINK_MINUTES / 60 })}</p>
      <WriteToUs about="forgot" lead={t('write')} none={t('staff')} />
      {google}
      {back}
    </Panel>
  );
}
