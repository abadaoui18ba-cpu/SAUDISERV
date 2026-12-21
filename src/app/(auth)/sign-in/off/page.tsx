import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { AUTH_LINK } from '@/components/auth/links';
import { Panel } from '@/components/ui/Panel';
import { env } from '@/server/env';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('auth.off'))('title') };
}

/**
 * Where an account Khayt's team turned off lands once it has proved who it is (decision 282): no
 * session was started. Says where to write when SUPPORT_EMAIL is set.
 */
export default async function AccountOffPage() {
  const t = await getTranslations('auth.off');
  const support = env().SUPPORT_EMAIL;
  return (
    <Panel title={t('title')} lead={t('lead')}>
      {support ? (
        <p className="m-0">
          {t('write')}{' '}
          <a href={`mailto:${support}`} dir="ltr" className="font-semibold text-ink underline underline-offset-4 hover:no-underline">
            {support}
          </a>
        </p>
      ) : (
        <p className="m-0">{t('ask')}</p>
      )}
      <div className="border-t border-line pt-4">
        <Link href="/sign-in" className={AUTH_LINK}>
          {t('back')}
        </Link>
      </div>
    </Panel>
  );
}
