import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { ActionForm, FormMessage } from '@/components/forms/ActionForm';
import { SubmitButton, TextField } from '@/components/forms/fields';
import { Card } from '@/components/ui/Card';
import { NAME_MAX } from '@/domain/shop';
import { getShopProfile } from '@/server/shops';
import { requireSection } from '@/server/viewer';
import { saveShopAction } from '../actions';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('setup.tabs'))('shop') };
}

/** The shop's names and the numbers printed on its tax invoices. */
export default async function ShopPage() {
  const viewer = await requireSection('settings');
  const [t, shop] = await Promise.all([getTranslations(), getShopProfile(viewer)]);
  return (
    <Card title={t('setup.tabs.shop')}>
      {shop.isDemo ? <p className="m-0 rounded-[10px] bg-surface-2 px-3 py-2">{t('shop.demo')}</p> : null}
      <ActionForm action={saveShopAction} className="grid gap-4 wide:grid-cols-2">
        <TextField name="nameAr" label={t('shop.nameAr')} lang="ar" dir="rtl" maxLength={NAME_MAX} defaultValue={shop.nameAr} />
        <TextField name="nameEn" label={t('shop.nameEn')} lang="en" dir="ltr" maxLength={NAME_MAX} defaultValue={shop.nameEn} optional />
        <TextField
          name="crNumber"
          label={t('shop.cr')}
          inputMode="numeric"
          dir="ltr"
          maxLength={14}
          defaultValue={shop.crNumber}
          hint={t('shop.crHint')}
          optional
        />
        <TextField
          name="vatNumber"
          label={t('shop.vat')}
          inputMode="numeric"
          dir="ltr"
          maxLength={19}
          defaultValue={shop.vatNumber}
          hint={t('shop.vatHint')}
          optional
        />
        <div className="flex flex-col gap-3 wide:col-span-2">
          <FormMessage />
          <SubmitButton className="self-start">{t('forms.save')}</SubmitButton>
        </div>
      </ActionForm>
    </Card>
  );
}
