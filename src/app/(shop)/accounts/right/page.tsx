import type { Metadata } from 'next';
import { getLocale, getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { ActionForm, FormMessage } from '@/components/forms/ActionForm';
import { SelectField, SubmitButton, TextField } from '@/components/forms/fields';
import { BackLink } from '@/components/ui/BackLink';
import { Card } from '@/components/ui/Card';
import { PageHeader } from '@/components/ui/PageHeader';
import { runsBooks } from '@/domain/modules/books/access';
import { RIGHT_WHYS } from '@/domain/modules/books/move';
import { formatMoney, signedMoney } from '@/i18n/format';
import { isolate } from '@/i18n/text';
import { moveForm } from '@/server/modules/books/boxes';
import { requireModule } from '@/server/viewer';
import { rightAction } from '../actions';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('books'))('right.title') };
}

/** What the bank, and the cash outside the drawers, really hold: typed once at the start, and whenever they differ. */
export default async function RightPage() {
  const viewer = await requireModule('books');
  if (!runsBooks(viewer.role)) notFound();
  const [{ boxes }, locale, t] = await Promise.all([moveForm(viewer), getLocale(), getTranslations('books')]);
  const hint = (known: number | null) => (known === null ? t('right.khaytNone') : `${t('right.khayt', { amount: isolate(known < 0 ? signedMoney(known, locale) : formatMoney(known, locale)) })}. ${t('right.leave')}`);
  return (
    <>
      <BackLink href="/accounts?tab=boxes" label={t('tabs.boxes')} />
      <PageHeader title={t('right.title')} subtitle={t('right.what')} />
      <Card className="max-w-[720px]">
        <ActionForm action={rightAction} className="flex flex-col gap-4">
          <TextField name="bank" label={t('right.bank')} hint={hint(boxes.bank)} inputMode="decimal" dir="ltr" autoComplete="off" maxLength={15} className="max-w-[420px]" />
          <TextField name="cash" label={t('right.cash')} hint={hint(boxes.cash)} inputMode="decimal" dir="ltr" autoComplete="off" maxLength={15} className="max-w-[420px]" />
          {boxes.bank === null && boxes.cash === null ? null : (
            <SelectField name="why" label={t('right.why')} defaultValue="" options={[{ value: '', label: t('right.whyNone') }, ...RIGHT_WHYS.map((w) => ({ value: w, label: t(`right.whys.${w}`) }))]} className="max-w-[420px]" />
          )}
          <FormMessage />
          <SubmitButton className="self-start">{t('right.save')}</SubmitButton>
        </ActionForm>
      </Card>
    </>
  );
}
