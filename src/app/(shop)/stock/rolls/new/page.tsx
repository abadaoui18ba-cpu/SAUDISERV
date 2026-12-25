import type { Metadata } from 'next';
import { getLocale, getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { ActionForm } from '@/components/forms/ActionForm';
import { TakeInFields } from '@/components/modules/stock/TakeInFields';
import { BackLink } from '@/components/ui/BackLink';
import { ButtonLink } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { PageHeader } from '@/components/ui/PageHeader';
import { keepsStock, seesCosts } from '@/domain/modules/stock/access';
import { localName } from '@/i18n/text';
import { clothChoices } from '@/server/modules/stock/cloths';
import { requireModule } from '@/server/viewer';
import { takeInAction } from '../../actions';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('stock'))('takeIn.title') };
}

/** Rolls that arrived, or that are on the shelf already when the shop starts. */
export default async function TakeInPage({ searchParams }: { searchParams: Promise<{ cloth?: string | string[] }> }) {
  const viewer = await requireModule('stock');
  if (!keepsStock(viewer.role)) notFound();
  const [cloths, { cloth }, locale, t] = await Promise.all([clothChoices(viewer), searchParams, getLocale(), getTranslations('stock')]);
  const chosen = cloths.find((c) => c.id === cloth) ?? (cloths.length === 1 ? cloths[0] : undefined);
  return (
    <>
      <BackLink href={chosen ? `/stock/cloth/${chosen.id}` : '/stock?tab=cloth'} label={chosen ? localName(locale, chosen.nameAr, chosen.nameEn) : t('tabs.cloth')} />
      <PageHeader title={t('takeIn.title')} subtitle={t('takeIn.lead')} />
      <Card>
        {cloths.length ? (
          <ActionForm action={takeInAction} className="flex flex-col gap-4">
            <TakeInFields cloths={cloths.map((c) => ({ id: c.id, name: localName(locale, c.nameAr, c.nameEn), roll: c.roll }))} clothId={chosen?.id ?? ''} costs={seesCosts(viewer.role)} />
          </ActionForm>
        ) : (
          <>
            <p className="m-0">{t('takeIn.noCloths')}</p>
            <ButtonLink href="/stock/new" variant="primary" className="self-start">
              {t('cloth.new')}
            </ButtonLink>
          </>
        )}
      </Card>
    </>
  );
}
