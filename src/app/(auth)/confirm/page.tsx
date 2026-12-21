import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { redirect } from 'next/navigation';
import { signOutAction } from '@/app/(auth)/actions';
import { ActionForm, FormMessage } from '@/components/forms/ActionForm';
import { PasswordField, SubmitButton, TextField } from '@/components/forms/fields';
import { buttonClass } from '@/components/ui/Button';
import { Panel } from '@/components/ui/Panel';
import { EMAIL_MAX, safeNext } from '@/domain/accounts';
import { EMAIL_CODE } from '@/domain/email';
import { ltr } from '@/i18n/text';
import { confirmState } from '@/server/auth/emails';
import { currentSession, sessionToConfirm } from '@/server/auth/session';
import { changeEmailAction, confirmEmailAction, sendEmailCodeAction } from './actions';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('auth.confirm'))('title'), robots: { index: false, follow: false } };
}

type Props = { searchParams: Promise<{ next?: string | string[] }> };

/**
 * Confirming the account's email address (decision 267): the only page an account that hasn't
 * confirmed it reaches once signed in. The code goes when the person signs in or presses "Send
 * the code", never just because the page opened. `next`: the invitation page the person was on.
 */
export default async function ConfirmPage({ searchParams }: Props) {
  const next = safeNext((await searchParams).next);
  const session = await sessionToConfirm();
  if (!session) redirect((await currentSession()) ? (next ?? '/') : '/sign-in');
  const state = await confirmState(session.userId);
  if (!state) redirect(next ?? '/');

  const [t, shell] = await Promise.all([getTranslations('auth.confirm'), getTranslations('shell')]);
  const email = ltr(state.email);
  const sent = state.codeEndsAt !== null;
  const nextField = next ? <input type="hidden" name="next" value={next} /> : null;
  const lead = sent
    ? t('sentTo', { length: EMAIL_CODE.length, email, minutes: EMAIL_CODE.ttlMinutes })
    : t('toSend', { length: EMAIL_CODE.length, email });

  return (
    <Panel title={t('title')} lead={lead}>
      {sent ? (
        <ActionForm action={confirmEmailAction} className="flex flex-col gap-4">
          {nextField}
          <TextField
            name="code"
            label={t('label')}
            inputMode="numeric"
            autoComplete="one-time-code"
            dir="ltr"
            maxLength={EMAIL_CODE.length + 4}
            className="max-w-[220px]"
            autoFocus
          />
          <FormMessage />
          <SubmitButton className="self-start">{t('submit')}</SubmitButton>
        </ActionForm>
      ) : null}

      <ActionForm action={sendEmailCodeAction} className={`flex flex-wrap items-center gap-2 ${sent ? 'border-t border-line pt-4' : ''}`}>
        {nextField}
        <SubmitButton variant={sent ? 'secondary' : 'primary'}>{sent ? t('resend') : t('send')}</SubmitButton>
        <FormMessage />
      </ActionForm>
      {sent ? <p className="m-0 text-[13.5px] text-muted">{t('spam')}</p> : null}

      {state.hasPassword ? (
        <details className="group rounded-[10px] border border-line px-4 py-1 open:pb-4">
          <summary className="flex min-h-11 cursor-pointer items-center font-semibold text-ink">{t('wrongAddress')}</summary>
          <ActionForm action={changeEmailAction} className="mt-2 flex flex-col gap-4">
            {nextField}
            <TextField
              name="email"
              label={t('newEmail')}
              type="email"
              inputMode="email"
              autoComplete="email"
              autoCapitalize="none"
              spellCheck={false}
              dir="ltr"
              maxLength={EMAIL_MAX}
            />
            <PasswordField name="password" label={t('password')} hint={t('passwordHint')} autoComplete="current-password" />
            <FormMessage />
            <SubmitButton variant="secondary" className="self-start">
              {t('change')}
            </SubmitButton>
          </ActionForm>
        </details>
      ) : null}

      <form action={signOutAction} className="flex flex-wrap items-center gap-1 border-t border-line pt-4">
        {nextField}
        <span className="text-[12.5px] text-muted">{t('notYou')}</span>
        <button type="submit" className={buttonClass('quiet', 'sm')}>
          {shell('signOut')}
        </button>
      </form>
    </Panel>
  );
}
