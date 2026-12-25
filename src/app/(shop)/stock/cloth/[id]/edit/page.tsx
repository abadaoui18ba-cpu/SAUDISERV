import type { Metadata } from 'next';
import { getLocale, getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { ClothForm } from '@/components/modules/stock/ClothForm';
import { BackLink } from '@/components/ui/BackLink';
import { Card } from '@/components/ui/Card';
import { PageHeader } from '@/components/ui/PageHeader';
import { keepsStock } from '@/domain/modules/stock/access';
import { isolate, localName } from '@/i18n/text';
import { clothFields } from '@/server/modules/stock/cloths';
import { requireModule } from '@/server/viewer';
import { saveClothAction } from '../../../actions';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('stock'))('cloth.edit') };
}

/** A cloth's own details. */
export default async function EditClothPage({ params }: { params: Promise<{ id: string }> }) {
  const viewer = await requireModule('stock');
  if (!keepsStock(viewer.role)) notFound();
  const { id } = await params;
  const [cloth, locale, t] = await Promise.all([clothFields(viewer, id), getLocale(), getTranslations('stock')]);
  if (!cloth) notFound();
  const name = localName(locale, cloth.nameAr, cloth.nameEn || null);
  return (
    <>
      <BackLink href={`/stock/cloth/${cloth.id}`} label={name} />
      <PageHeader title={t('form.editTitle', { cloth: isolate(name) })} />
      <Card>
        <ClothForm action={saveClothAction.bind(null, cloth.id)} value={cloth} />
      </Card>
    </>
  );
}
