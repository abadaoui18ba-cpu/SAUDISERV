import { getTranslations } from 'next-intl/server';
import { EmailField } from '@/components/auth/SignUpForm';
import { ActionForm, FormMessage } from '@/components/forms/ActionForm';
import { PasswordField, SubmitButton } from '@/components/forms/fields';
import { PASSWORD } from '@/domain/accounts';
import { FRESH_MINUTES, type AccountDetails } from '@/server/auth/accounts';
import { emailsOn } from '@/server/email';
import { addEmailAction, changePasswordAction, choosePasswordAction } from './actions';

/**
 * The password part of My account (decision 259): change it with the current one; or, for an
 * account without one, choose a first password (made with Google) or add an email address and
 * a password (made with a mobile number), which needs a sign-in from the last few minutes. With
 * emails on, an added address is confirmed with an emailed code before Khayt opens again.
 */
export async function PasswordCard({ account, fresh }: { account: AccountDetails; fresh: boolean }) {
  const t = await getTranslations();
  const hint = t('auth.signUp.passwordHint', { min: PASSWORD.min });
  // Tells the browser's password manager which account the new password is for.
  const username = account.email ? <input type="email" name="username" autoComplete="username" value={account.email} readOnly hidden /> : null;

  if (account.hasPassword) {
    return (
      <ActionForm action={changePasswordAction} className="flex flex-col gap-3">
        {username}
        <PasswordField name="currentPassword" label={t('account.password.current')} autoComplete="current-password" />
        <PasswordField name="newPassword" label={t('account.password.new')} hint={hint} autoComplete="new-password" />
        <FormMessage />
        <SubmitButton className="self-start">{t('account.password.change')}</SubmitButton>
      </ActionForm>
    );
  }

  const lead = <p className="m-0 text-muted">{account.email ? t('account.password.chooseLead') : t('account.password.addLead')}</p>;
  if (!fresh) {
    return (
      <>
        {lead}
        <p className="m-0">{t('account.password.signInAgain', { minutes: FRESH_MINUTES })}</p>
      </>
    );
  }
  return account.email ? (
    <ActionForm action={choosePasswordAction} className="flex flex-col gap-3">
      {lead}
      {username}
      <PasswordField name="newPassword" label={t('account.password.new')} hint={hint} autoComplete="new-password" />
      <FormMessage />
      <SubmitButton className="self-start">{t('account.password.choose')}</SubmitButton>
    </ActionForm>
  ) : (
    <ActionForm action={addEmailAction} className="flex flex-col gap-3">
      {lead}
      <EmailField label={t('account.email')} />
      <PasswordField name="newPassword" label={t('account.password.new')} hint={hint} autoComplete="new-password" />
      {emailsOn() ? <p className="m-0 text-[13.5px] text-muted">{t('account.password.addConfirm')}</p> : null}
      <FormMessage />
      <SubmitButton className="self-start">{t('account.password.add')}</SubmitButton>
    </ActionForm>
  );
}
