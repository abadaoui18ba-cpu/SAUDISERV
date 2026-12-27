import { getTranslations } from 'next-intl/server';
import type { ReactNode } from 'react';
import { PageHeader } from '@/components/ui/PageHeader';
import { SegNav } from '@/components/ui/SegNav';
import { shopModules } from '@/server/modules/gate';
import { requireSection } from '@/server/viewer';

/** Setup (owner only): the prototype's tabs that release 1 has so far, catalog first. Each page checks again. */
export default async function SettingsLayout({ children }: { children: ReactNode }) {
  const viewer = await requireSection('settings');
  const [t, modules] = await Promise.all([getTranslations('setup'), shopModules(viewer)]);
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
          ...(modules.length ? [{ href: '/settings/sections', label: t('tabs.sections') }] : []),
          { href: '/settings/activity', label: t('tabs.activity') },
        ]}
      />
      {children}
    </>
  );
}
