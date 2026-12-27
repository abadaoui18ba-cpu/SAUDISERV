import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { ActionForm, FormMessage } from '@/components/forms/ActionForm';
import { SubmitButton, TextField } from '@/components/forms/fields';
import { Panel } from '@/components/ui/Panel';
import { formatSaudiMobile } from '@/domain/phone';
import { SIGN_IN_CODE } from '@/domain/signin';
import { ltr } from '@/i18n/text';
import { pendingCodeMobile } from '@/server/auth/codes';
import { sentCodeId } from '@/server/auth/session';
import { textsOn } from '@/server/provider';
import { resendCodeAction, verifyCodeAction } from '../../actions';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('auth.code'))('title') };
}

export default async function CodePage() {
  if (!textsOn()) redirect('/sign-in');
  const codeId = await sentCodeId();
  const mobile = codeId ? await pendingCodeMobile(codeId) : null;
  if (!mobile) redirect('/sign-in/mobile');

  const t = await getTranslations('auth.code');
  const lead = t('sentTo', {
    length: SIGN_IN_CODE.length,
    mobile: ltr(formatSaudiMobile(mobile)),
    minutes: SIGN_IN_CODE.ttlSeconds / 60,
  });
  return (
    <Panel title={t('title')} lead={lead}>
      <ActionForm action={verifyCodeAction} className="flex flex-col gap-4">
        <TextField
          name="code"
          label={t('label')}
          inputMode="numeric"
          autoComplete="one-time-code"
          dir="ltr"
          maxLength={SIGN_IN_CODE.length + 4}
          className="max-w-[220px]"
          autoFocus
        />
        <FormMessage />
        <SubmitButton className="self-start">{t('submit')}</SubmitButton>
      </ActionForm>
      <div className="flex flex-wrap items-center gap-2 border-t border-line pt-4">
        <ActionForm action={resendCodeAction} className="flex flex-wrap items-center gap-2">
          <SubmitButton variant="secondary">{t('resend')}</SubmitButton>
          <FormMessage />
        </ActionForm>
        <Link href="/sign-in/mobile" className="inline-flex min-h-11 items-center px-2 font-semibold text-ink underline-offset-4 hover:underline">
          {t('changeNumber')}
        </Link>
      </div>
    </Panel>
  );
}
