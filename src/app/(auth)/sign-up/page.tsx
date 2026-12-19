import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { ActionForm, FormMessage } from '@/components/forms/ActionForm';
import { SubmitButton, TextField } from '@/components/forms/fields';
import { Panel } from '@/components/ui/Panel';
import { NAME_MAX } from '@/domain/shop';
import { currentSession } from '@/server/auth/session';
import { createShopAction } from '../actions';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('auth.signUp'))('title') };
}

/** A new shop: its name and the owner's. The rest waits in Setup. */
export default async function SignUpPage() {
  if (!(await currentSession())) redirect('/sign-in');
  const t = await getTranslations('auth.signUp');
  return (
    <Panel title={t('title')} lead={t('lead')}>
      <ActionForm action={createShopAction} className="flex flex-col gap-4">
        <TextField name="shopNameAr" label={t('shopNameAr')} lang="ar" dir="rtl" maxLength={NAME_MAX} autoComplete="organization" autoFocus />
        <TextField name="shopNameEn" label={t('shopNameEn')} lang="en" dir="ltr" maxLength={NAME_MAX} optional />
        <TextField name="ownerName" label={t('ownerName')} maxLength={NAME_MAX} autoComplete="name" />
        <FormMessage />
        <div className="flex flex-wrap items-center gap-3">
          <SubmitButton>{t('submit')}</SubmitButton>
          <Link href="/sign-in/shop" className="inline-flex min-h-11 items-center px-2 font-semibold text-ink underline-offset-4 hover:underline">
            {t('back')}
          </Link>
        </div>
      </ActionForm>
    </Panel>
  );
}
