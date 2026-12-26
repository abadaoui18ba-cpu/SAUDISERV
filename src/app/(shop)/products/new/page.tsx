import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { ActionForm } from '@/components/forms/ActionForm';
import { NewItemFields } from '@/components/modules/retail/NewItemFields';
import { BackLink } from '@/components/ui/BackLink';
import { PageHeader } from '@/components/ui/PageHeader';
import { managesProducts } from '@/domain/modules/retail/access';
import { GOODS_UNITS } from '@/domain/modules/retail/item';
import { GOODS_GROUPS } from '@/domain/modules/retail/ready';
import { newItemsView } from '@/server/modules/retail/items';
import { requireModule } from '@/server/viewer';
import { addItemsAction } from '../actions';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('retail'))('new.title') };
}

/** What the shop sells beside what it makes: ticked in a ready list, or typed as its own (decision 487). */
export default async function NewItemsPage() {
  const viewer = await requireModule('retail');
  if (!managesProducts(viewer.role)) notFound();
  const [t, view] = await Promise.all([getTranslations('retail'), newItemsView(viewer)]);
  const groups = Object.fromEntries(GOODS_GROUPS.map((g) => [g, t(`groups.${g}`)])) as Record<(typeof GOODS_GROUPS)[number], string>;
  const have = Object.fromEntries([...view.have].map(([key, id]) => [key, { href: `/products/${id}`, label: t('new.have') }]));
  return (
    <>
      <BackLink href="/products" label={t('title')} />
      <PageHeader title={t('new.title')} subtitle={t('new.lead')} />
      <ActionForm action={addItemsAction} className="flex flex-col gap-4">
        <NewItemFields groups={groups} units={Object.fromEntries(GOODS_UNITS.map((u) => [u, t(`unit.${u}`)]))} have={have} vat={view.vat} />
      </ActionForm>
    </>
  );
}
