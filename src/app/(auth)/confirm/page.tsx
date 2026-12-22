import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { redirect } from 'next/navigation';
import { signOutAction } from '@/app/(auth)/actions';
import { MovesOn } from '@/components/auth/MovesOn';
import { ContactLine } from '@/components/brand/ContactLine';
import { ActionForm, FormMessage } from '@/components/forms/ActionForm';
import { PasswordField, SubmitButton, TextField } from '@/components/forms/fields';
import { buttonClass } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import { Panel } from '@/components/ui/Panel';
import { EMAIL_MAX, safeNext, WELCOME_PATH } from '@/domain/accounts';
import { EMAIL_CODE } from '@/domain/email';
import { TRIAL_DAYS } from '@/domain/subscription';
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
 * the code", never just because the page opened. `next`: the invitation page the person was on,
 * or, right after sign-up, the welcome page: the page then says the account is made, and where
 * the person is in signing up (decision 300). Confirmed, a new shop's owner always sees the welcome
 * page, also when they come back to confirm another day: it sends anyone else to the shop. Confirmed
 * elsewhere, with the email's button, this page moves on by itself.
 */
export default async function ConfirmPage({ searchParams }: Props) {
  const next = safeNext((await searchParams).next);
  const session = await sessionToConfirm();
  if (!session) redirect((await currentSession()) ? (next ?? WELCOME_PATH) : '/sign-in');
  const state = await confirmState(session.userId);
  if (!state) redirect(next ?? WELCOME_PATH);

  const [t, shell] = await Promise.all([getTranslations('auth.confirm'), getTranslations('shell')]);
  const email = ltr(state.email);
  const sent = state.codeEndsAt !== null;
  const nextField = next ? <input type="hidden" name="next" value={next} /> : null;
  const created = next === WELCOME_PATH;
  const lead = sent
    ? t(created ? 'created.lead' : 'sentTo', { length: EMAIL_CODE.length, email, minutes: EMAIL_CODE.ttlMinutes })
    : t('toSend', { length: EMAIL_CODE.length, email });

  return (
    <Panel title={created ? t('created.title') : t('title')} lead={lead} mark={created ? <Icon name="check" size={22} /> : undefined}>
      <MovesOn />
      {created ? (
        <ol aria-label={t('created.steps.label')} className="m-0 flex list-none flex-col gap-2 rounded-[12px] bg-surface-2 p-3 text-[14.5px]">
          <li className="flex items-center gap-2.5">
            <span aria-hidden="true" className="grid size-6 flex-none place-items-center rounded-full bg-good text-surface">
              <Icon name="check" size={14} />
            </span>
            {t('created.steps.account')}
          </li>
          <li aria-current="step" className="flex items-center gap-2.5 font-semibold">
            <span aria-hidden="true" className="grid size-6 flex-none place-items-center rounded-full bg-ink text-[12.5px] text-bg">
              2
            </span>
            {t('created.steps.confirm')}
          </li>
          <li className="flex items-center gap-2.5 text-muted">
            <span aria-hidden="true" className="grid size-6 flex-none place-items-center rounded-full border border-line text-[12.5px]">
              3
            </span>
            {t('created.steps.trial', { days: TRIAL_DAYS })}
          </li>
        </ol>
      ) : null}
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
      {sent && created ? <p className="m-0 text-[13.5px] text-muted">{t('created.button')}</p> : null}
      {sent ? <p className="m-0 text-[13.5px] text-muted">{t('spam')}</p> : null}
      <ContactLine about="code" className="text-muted" />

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
