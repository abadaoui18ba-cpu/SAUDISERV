import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { AUTH_LINK } from '@/components/auth/links';
import { Panel } from '@/components/ui/Panel';
import { RESET_LINK_MINUTES } from '@/domain/accounts';
import { googleConfigured } from '@/server/auth/google';
import { env } from '@/server/env';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('auth.forgot'))('title') };
}

/**
 * Forgot your password? (decision 259): Khayt sends no emails yet, so the page says how to ask
 * Khayt's team for a link (`pnpm account reset-link`), and where to write when SUPPORT_EMAIL is set.
 */
export default async function ForgotPasswordPage() {
  const t = await getTranslations('auth.forgot');
  const support = env().SUPPORT_EMAIL;
  return (
    <Panel title={t('title')} lead={t('lead')}>
      <p className="m-0">{t('how', { hours: RESET_LINK_MINUTES / 60 })}</p>
      {support ? (
        <p className="m-0">
          {t('write')}{' '}
          <a href={`mailto:${support}`} dir="ltr" className="font-semibold text-ink underline underline-offset-4 hover:no-underline">
            {support}
          </a>
        </p>
      ) : null}
      <p className="m-0 text-muted">{t('staff')}</p>
      {googleConfigured() ? <p className="m-0 text-muted">{t('google')}</p> : null}
      <div className="border-t border-line pt-4">
        <Link href="/sign-in" className={AUTH_LINK}>
          {t('back')}
        </Link>
      </div>
    </Panel>
  );
}
