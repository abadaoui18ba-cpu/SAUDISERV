import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { redirect } from 'next/navigation';
import { ActionForm, FormMessage } from '@/components/forms/ActionForm';
import { SubmitButton, TextField } from '@/components/forms/fields';
import { Panel } from '@/components/ui/Panel';
import { currentSession } from '@/server/auth/session';
import { requestCodeAction } from '../actions';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('auth.signIn'))('title') };
}

/** Sign-in and sign-up both start with the mobile number. */
export default async function SignInPage() {
  if (await currentSession()) redirect('/');
  const t = await getTranslations('auth.signIn');
  return (
    <Panel title={t('title')} lead={t('lead')}>
      <ActionForm action={requestCodeAction} className="flex flex-col gap-4">
        <TextField
          name="mobile"
          label={t('mobile')}
          type="tel"
          inputMode="tel"
          autoComplete="tel"
          dir="ltr"
          placeholder="05X XXX XXXX"
          autoFocus
        />
        <FormMessage />
        <SubmitButton className="self-start">{t('submit')}</SubmitButton>
      </ActionForm>
      <p className="m-0 border-t border-line pt-4 text-[12.5px] text-muted">{t('newShop')}</p>
    </Panel>
  );
}
