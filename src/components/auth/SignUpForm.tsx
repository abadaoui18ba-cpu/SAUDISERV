import { getTranslations } from 'next-intl/server';
import { signUpAction } from '@/app/(auth)/actions';
import { ActionForm, FormMessage } from '@/components/forms/ActionForm';
import { PasswordField, SubmitButton, TextField } from '@/components/forms/fields';
import { EMAIL_MAX, PASSWORD } from '@/domain/accounts';
import { NAME_MAX } from '@/domain/shop';

/**
 * A new shop's account (decision 254): the owner's full name, the shop's name, an email address
 * and a password. On the sign-up page and at the end of the landing page.
 */
export async function SignUpForm({ className, autoFocus }: { className?: string; autoFocus?: boolean }) {
  const t = await getTranslations('auth.signUp');
  return (
    <ActionForm action={signUpAction} className={className ?? 'flex flex-col gap-4'}>
      <TextField name="name" label={t('name')} maxLength={NAME_MAX} autoComplete="name" autoFocus={autoFocus} />
      <TextField name="shopName" label={t('shopName')} maxLength={NAME_MAX} autoComplete="organization" dir="auto" />
      <EmailField label={t('email')} />
      <PasswordField name="password" label={t('password')} hint={t('passwordHint', { min: PASSWORD.min })} autoComplete="new-password" />
      <FormMessage />
      <SubmitButton className="self-start justify-self-start">{t('submit')}</SubmitButton>
    </ActionForm>
  );
}

/** An account's email address: typed left to right, and offered by the browser and password managers. */
export function EmailField({ label, autoFocus }: { label: string; autoFocus?: boolean }) {
  return (
    <TextField
      name="email"
      label={label}
      type="email"
      inputMode="email"
      autoComplete="username"
      autoCapitalize="none"
      spellCheck={false}
      dir="ltr"
      maxLength={EMAIL_MAX}
      autoFocus={autoFocus}
    />
  );
}
