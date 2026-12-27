import type { Metadata } from 'next';
import { getLocale, getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { ActionForm } from '@/components/forms/ActionForm';
import { CampaignFields } from '@/components/modules/reach/CampaignFields';
import { nameOf } from '@/components/modules/reach/text';
import { AutoSelect } from '@/components/ui/AutoSelect';
import { BackLink } from '@/components/ui/BackLink';
import { buttonClass, ButtonLink } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Note } from '@/components/ui/Note';
import { PageHeader } from '@/components/ui/PageHeader';
import { HAND_OFFERS_A_DAY } from '@/domain/messages';
import { runsReach } from '@/domain/modules/reach/access';
import { GROUPS } from '@/domain/modules/reach/groups';
import { REST_DAYS } from '@/domain/modules/reach/texts';
import { campaignStart } from '@/server/modules/reach/campaigns';
import { requireModule } from '@/server/viewer';
import { campaignAction } from '../../actions';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('reach'))('campaign.title') };
}

/** Words to one of the groups: who gets them, the message, and what the first of them will read. */
export default async function NewCampaignPage({ searchParams }: { searchParams: Promise<{ group?: string | string[] }> }) {
  const viewer = await requireModule('reach');
  if (!runsReach(viewer.role)) notFound();
  const [search, locale, t] = await Promise.all([searchParams, getLocale(), getTranslations('reach')]);
  const start = await campaignStart(viewer, search.group === undefined ? 'all' : String(search.group));
  if (!start) notFound();
  const [ar, en] = await Promise.all([getTranslations({ locale: 'ar', namespace: 'reach.campaign' }), getTranslations({ locale: 'en', namespace: 'reach.campaign' })]);
  const { shop, people } = start;
  return (
    <>
      <BackLink href="/marketing?tab=groups" label={t('tabs.groups')} />
      <PageHeader title={t('campaign.title')} subtitle={t('campaign.lead')} />
      <Card title={t('campaign.to')} titleId="to">
        <form method="get" className="flex flex-wrap items-center gap-3">
          <AutoSelect name="group" label={t('groups.group')} value={start.group} options={GROUPS.map((g) => ({ value: g, label: t(`groups.names.${g}`) }))} />
          <noscript><button className={buttonClass('secondary', 'sm')}>{t('campaign.show')}</button></noscript>
          <span role="status" className="font-semibold">{t('campaign.people', { count: people })}</span>
        </form>
        <p className="m-0 max-w-[80ch] text-[12.5px] text-muted">
          {t('campaign.who')} {start.resting ? t('campaign.resting', { count: start.resting, days: REST_DAYS }) : null}
        </p>
      </Card>
      {people ? (
        <Card title={t('campaign.words')} titleId="words">
          {start.offers.length ? (
            <Note tone="info">
              {t('campaign.offersOn')} {start.offers.map((o) => nameOf(o, locale)).join(locale === 'ar' ? '، ' : ', ')}
            </Note>
          ) : null}
          <ActionForm key={start.group} action={campaignAction.bind(null, start.group)} className="flex flex-col gap-4">
            <CampaignFields
              people={people}
              byHand={start.byHand}
              name={locale === 'ar' ? start.name.ar : start.name.en}
              body={start.body}
              examples={{
                ar: { first: start.first.ar ?? start.first.en ?? '', shop: shop.nameAr, stop: ar('stop') },
                en: start.english ? { first: start.first.en ?? '', shop: shop.nameEn ?? shop.nameAr, stop: en('stop') } : null,
              }}
            />
          </ActionForm>
          <p className="m-0 max-w-[80ch] text-[12.5px] text-muted">{start.byHand ? t('campaign.byHand', { most: HAND_OFFERS_A_DAY }) : t('campaign.byItself')}</p>
        </Card>
      ) : (
        <Card>
          <p className="m-0 max-w-[70ch] text-muted">{t('campaign.nobody')}</p>
          <ButtonLink href={`/marketing/groups/${start.group}`} className="self-start">{t('campaign.seeGroup')}</ButtonLink>
        </Card>
      )}
    </>
  );
}
