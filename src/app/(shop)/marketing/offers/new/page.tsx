import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { ActionForm } from '@/components/forms/ActionForm';
import { OfferFields } from '@/components/modules/reach/OfferFields';
import { BackLink } from '@/components/ui/BackLink';
import { Card } from '@/components/ui/Card';
import { PageHeader } from '@/components/ui/PageHeader';
import { riyadhDay } from '@/domain/calendar';
import { runsReach } from '@/domain/modules/reach/access';
import { isOfferKind } from '@/domain/modules/reach/card';
import { offersView } from '@/server/modules/reach/offers';
import { requireModule } from '@/server/viewer';
import { offerAction } from '../../actions';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('reach'))('offer.title') };
}

/** A new offer, or the shop's loyalty card (`?kind=card`). */
export default async function NewOfferPage({ searchParams }: { searchParams: Promise<{ kind?: string | string[] }> }) {
  const viewer = await requireModule('reach');
  if (!runsReach(viewer.role)) notFound();
  const [search, t, { card }] = await Promise.all([searchParams, getTranslations('reach'), offersView(viewer)]);
  // One whose last day has passed gives its place to a new one.
  const hasCard = card !== null && !card.over, kind = isOfferKind(search.kind) && !(search.kind === 'card' && hasCard) ? search.kind : 'every';
  return (
    <>
      <BackLink href="/marketing?tab=offers" label={t('tabs.offers')} />
      <PageHeader title={t(kind === 'card' ? 'offer.cardTitle' : 'offer.title')} subtitle={t('offers.how')} />
      <Card className="max-w-[860px]">
        <ActionForm action={offerAction.bind(null, null)} className="group/kind flex flex-col gap-4">
          <OfferFields offer={null} kind={kind} today={riyadhDay(new Date())} hasCard={hasCard} />
        </ActionForm>
      </Card>
    </>
  );
}
