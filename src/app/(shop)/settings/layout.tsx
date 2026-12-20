import { getTranslations } from 'next-intl/server';
import type { ReactNode } from 'react';
import { PageHeader } from '@/components/ui/PageHeader';
import { SegNav } from '@/components/ui/SegNav';
import { requireSection } from '@/server/viewer';

/** Setup (owner only): the prototype's tabs that release 1 has so far, catalog first. Each page checks again. */
export default async function SettingsLayout({ children }: { children: ReactNode }) {
  await requireSection('settings');
  const t = await getTranslations('setup');
  return (
    <>
      <PageHeader title={t('title')} subtitle={t('lead')} />
      <SegNav
        label={t('tabs.label')}
        items={[
          { href: '/settings/catalog', label: t('tabs.catalog') },
          { href: '/settings/team', label: t('tabs.team') },
          { href: '/settings/messages', label: t('tabs.messages') },
          { href: '/settings/branches', label: t('tabs.branches') },
          { href: '/settings/shop', label: t('tabs.shop') },
          { href: '/settings/activity', label: t('tabs.activity') },
        ]}
      />
      {children}
    </>
  );
}
