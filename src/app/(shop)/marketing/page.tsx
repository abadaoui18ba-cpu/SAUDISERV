import type { Metadata } from 'next';
import { getLocale, getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import type { ReactNode } from 'react';
import { CampaignsTab } from '@/components/modules/reach/CampaignsTab';
import { FamilyTab } from '@/components/modules/reach/FamilyTab';
import { GroupsTab } from '@/components/modules/reach/GroupsTab';
import { OffersTab } from '@/components/modules/reach/OffersTab';
import { SeasonTab } from '@/components/modules/reach/SeasonTab';
import { ButtonLink } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import { Note } from '@/components/ui/Note';
import { PageHeader } from '@/components/ui/PageHeader';
import { SegLinks } from '@/components/ui/SegLinks';
import { runsReach } from '@/domain/modules/reach/access';
import { campaignsView } from '@/server/modules/reach/campaigns';
import { familyView } from '@/server/modules/reach/occasions';
import { offersView } from '@/server/modules/reach/offers';
import { groupsView } from '@/server/modules/reach/people';
import { seasonView } from '@/server/modules/reach/season';
import { requireModule } from '@/server/viewer';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('reach'))('title') };
}

const TABS = ['season', 'groups', 'campaigns', 'offers', 'family'] as const;
/** The front desk's part: what it sends, and the occasions it writes down. */
const DESK_TABS = ['campaigns', 'family'] as const;
const DONE = ['season', 'offerAdded', 'offerSaved', 'offerOn', 'offerOff', 'occasion', 'reminded', 'aside'] as const;

/** The shop's customers and marketing: the season, the groups, the campaigns, the offers with the loyalty card, and the families. */
export default async function MarketingPage({ searchParams }: { searchParams: Promise<Partial<Record<'tab' | 'done', string | string[]>>> }) {
  const viewer = await requireModule('reach');
  const [search, locale, t] = await Promise.all([searchParams, getLocale(), getTranslations('reach')]);
  const owner = runsReach(viewer.role), tabs: readonly (typeof TABS)[number][] = owner ? TABS : DESK_TABS, tab = search.tab === undefined ? tabs[0] : tabs.find((x) => x === search.tab);
  if (!tab) notFound();
  const at = { locale, t };
  let body: ReactNode;
  switch (tab) {
    case 'season':
      body = <SeasonTab {...at} view={await seasonView(viewer)} />;
      break;
    case 'groups':
      body = <GroupsTab {...at} view={await groupsView(viewer)} />;
      break;
    case 'campaigns':
      body = <CampaignsTab {...at} view={await campaignsView(viewer)} owner={owner} />;
      break;
    case 'offers':
      body = <OffersTab {...at} view={await offersView(viewer)} />;
      break;
    default:
      body = <FamilyTab {...at} view={await familyView(viewer)} />;
  }
  const done = DONE.find((x) => x === search.done);
  return (
    <>
      <PageHeader title={t('title')} subtitle={t(owner ? 'lead' : 'leadDesk')} actions={owner ? <ButtonLink href="/marketing/campaigns/new" variant="primary"><Icon name="send" size={16} />{t('newCampaign')}</ButtonLink> : null} />
      <SegLinks label={t('tabs.label')} items={tabs.map((x) => ({ key: x, href: x === tabs[0] ? '/marketing' : `/marketing?tab=${x}`, current: x === tab, label: t(`tabs.${x}`) }))} />
      {done ? (
        <Note tone="good" icon="check">
          <span role="status">{t(`done.${done}`)}</span>
        </Note>
      ) : null}
      {body}
    </>
  );
}
