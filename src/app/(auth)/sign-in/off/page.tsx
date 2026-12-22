import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { AUTH_LINK } from '@/components/auth/links';
import { WriteToUs } from '@/components/brand/WriteToUs';
import { Panel } from '@/components/ui/Panel';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('auth.off'))('title') };
}

/**
 * Where an account Khayt's team turned off lands once it has proved who it is (decision 282): no
 * session was started. Says where to write (decision 364).
 */
export default async function AccountOffPage() {
  const t = await getTranslations('auth.off');
  return (
    <Panel title={t('title')} lead={t('lead')}>
      <WriteToUs about="off" lead={t('write')} none={t('ask')} />
      <div className="border-t border-line pt-4">
        <Link href="/sign-in" className={AUTH_LINK}>
          {t('back')}
        </Link>
      </div>
    </Panel>
  );
}
