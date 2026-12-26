import type { Metadata } from 'next';
import { getLocale, getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { ActionForm, FormMessage } from '@/components/forms/ActionForm';
import { CheckboxField, SelectField, SubmitButton, TextField } from '@/components/forms/fields';
import { SizeFields } from '@/components/modules/retail/SizeFields';
import { BackLink } from '@/components/ui/BackLink';
import { Card } from '@/components/ui/Card';
import { PageHeader } from '@/components/ui/PageHeader';
import { managesProducts } from '@/domain/modules/retail/access';
import { GOODS_NAME_MAX } from '@/domain/modules/retail/item';
import { GOODS_GROUPS } from '@/domain/modules/retail/ready';
import { isolate, localName } from '@/i18n/text';
import { itemFields } from '@/server/modules/retail/items';
import { requireModule } from '@/server/viewer';
import { saveItemAction } from '../../actions';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('retail'))('title') };
}

/** Changes an item: its name, price and group, when to be told it runs low, its sizes with their barcodes, or stops it. */
export default async function EditItemPage({ params }: { params: Promise<{ id: string }> }) {
  const viewer = await requireModule('retail');
  if (!managesProducts(viewer.role)) notFound();
  const { id } = await params;
  const [item, locale, t, tf] = await Promise.all([itemFields(viewer, id), getLocale(), getTranslations('retail'), getTranslations('retail.fields')]);
  if (!item) notFound();
  return (
    <>
      <BackLink href={`/products/${item.id}`} label={localName(locale, item.nameAr, item.nameEn || null)} />
      <PageHeader title={t('edit.title', { item: isolate(localName(locale, item.nameAr, item.nameEn || null)) })} />
      <ActionForm action={saveItemAction.bind(null, item.id)} className="flex flex-col gap-4">
        <Card>
          <div className="flex flex-wrap items-start gap-3">
            <TextField name="nameAr" label={tf('nameAr')} defaultValue={item.nameAr} maxLength={GOODS_NAME_MAX} className="flex-[2_1_200px]" />
            <TextField name="nameEn" label={tf('nameEn')} defaultValue={item.nameEn} maxLength={GOODS_NAME_MAX} dir="auto" className="flex-[2_1_200px]" />
            <SelectField name="group" label={tf('group')} options={GOODS_GROUPS.map((g) => ({ value: g, label: t(`groups.${g}`) }))} defaultValue={item.group} className="flex-[1_1_160px]" />
          </div>
          <div className="flex flex-wrap items-start gap-3">
            <TextField name="price" label={tf(item.vat ? 'priceVat' : 'price')} hint={t(`unit.${item.unit}`)} defaultValue={item.price} inputMode="decimal" dir="ltr" maxLength={10} autoComplete="off" className="flex-[1_1_140px]" />
            <TextField name="min" label={tf('min')} defaultValue={item.min} inputMode="decimal" dir="ltr" maxLength={9} autoComplete="off" className="flex-[1_1_180px]" />
          </div>
          <CheckboxField name="active" label={tf('active')} hint={tf('activeHint')} defaultChecked={item.active} />
        </Card>
        <Card title={tf('sizes')} titleId="sizes">
          <SizeFields sizes={item.sizes.map((s) => ({ id: s.id, label: s.label, code: s.code, active: s.active }))} />
        </Card>
        <FormMessage />
        <SubmitButton className="self-start">{tf('save')}</SubmitButton>
      </ActionForm>
    </>
  );
}
