import type { Metadata } from 'next';
import { getLocale, getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { ActionForm } from '@/components/forms/ActionForm';
import { OfferFields } from '@/components/modules/reach/OfferFields';
import { nameOf } from '@/components/modules/reach/text';
import { BackLink } from '@/components/ui/BackLink';
import { Card } from '@/components/ui/Card';
import { PageHeader } from '@/components/ui/PageHeader';
import { riyadhDay } from '@/domain/calendar';
import { runsReach } from '@/domain/modules/reach/access';
import { offerOf } from '@/server/modules/reach/offers';
import { requireModule } from '@/server/viewer';
import { offerAction } from '../../../actions';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('reach'))('offer.change') };
}

/** An offer changed: the orders that took it keep what they took. */
export default async function EditOfferPage({ params }: { params: Promise<{ id: string }> }) {
  const viewer = await requireModule('reach');
  if (!runsReach(viewer.role)) notFound();
  const [{ id }, locale, t] = await Promise.all([params, getLocale(), getTranslations('reach')]), offer = await offerOf(viewer, id);
  if (!offer) notFound();
  return (
    <>
      <BackLink href="/marketing?tab=offers" label={t('tabs.offers')} />
      <PageHeader title={t('offer.change')} subtitle={nameOf(offer, locale)} />
      <Card className="max-w-[860px]">
        <ActionForm action={offerAction.bind(null, offer.id)} className="flex flex-col gap-4">
          <OfferFields offer={offer} kind={offer.kind} today={riyadhDay(new Date())} hasCard />
        </ActionForm>
        <p className="m-0 text-[12.5px] text-muted">{t('offer.after')}{offer.kind === 'card' ? ` ${t('offer.cardAfter')}` : null}</p>
      </Card>
    </>
  );
}
