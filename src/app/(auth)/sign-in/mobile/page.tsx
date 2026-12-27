import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { AUTH_LINK } from '@/components/auth/links';
import { ActionForm, FormMessage } from '@/components/forms/ActionForm';
import { SubmitButton, TextField } from '@/components/forms/fields';
import { Panel } from '@/components/ui/Panel';
import { confirmFirst } from '@/server/auth/confirm-first';
import { currentSession } from '@/server/auth/session';
import { textsOn } from '@/server/provider';
import { requestCodeAction } from '../../actions';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('auth.mobile'))('title') };
}

/**
 * Signing in with a mobile number and a texted code, for the accounts made that way (decision
 * 256). Linked from the sign-in page in development only, where the outbox is the phone; closed
 * while no provider sends texts (decision 345).
 */
export default async function MobileSignInPage() {
  if (await currentSession()) redirect('/');
  if (!textsOn()) redirect('/sign-in');
  await confirmFirst();
  const t = await getTranslations('auth.mobile');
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
      <div className="border-t border-line pt-4">
        <Link href="/sign-in" className={AUTH_LINK}>
          {t('withEmail')}
        </Link>
      </div>
    </Panel>
  );
}
