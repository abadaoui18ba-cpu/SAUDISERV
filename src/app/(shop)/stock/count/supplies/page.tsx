import type { Metadata } from 'next';
import { getLocale, getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { ActionForm, FormMessage } from '@/components/forms/ActionForm';
import { SubmitButton } from '@/components/forms/fields';
import { CountRows } from '@/components/modules/stock/CountRows';
import { quantityText } from '@/components/modules/stock/text';
import { BackLink } from '@/components/ui/BackLink';
import { ButtonLink } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { PageHeader } from '@/components/ui/PageHeader';
import { keepsStock } from '@/domain/modules/stock/access';
import { isolate, localName } from '@/i18n/text';
import { supplyList } from '@/server/modules/stock/supplies';
import { requireModule } from '@/server/viewer';
import { countSuppliesAction } from '../../actions';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('stock'))('count.supplies') };
}

/** Counts the supplies: what there is of each. */
export default async function CountSuppliesPage() {
  const viewer = await requireModule('stock');
  if (!keepsStock(viewer.role)) notFound();
  const [supplies, locale, t] = await Promise.all([supplyList(viewer), getLocale(), getTranslations('stock')]);
  return (
    <>
      <BackLink href="/stock?tab=count" label={t('count.back')} />
      <PageHeader title={t('count.supplies')} subtitle={t('count.suppliesBody')} />
      <Card>
        {supplies.length ? (
          <ActionForm action={countSuppliesAction} className="flex flex-col gap-4">
            <CountRows
              heads={{ name: t('columns.item'), written: t('columns.inSystem'), counted: t('columns.countedQty') }}
              rows={supplies.map((s) => {
                const name = localName(locale, s.nameAr, s.nameEn);
                return { key: s.id, name: <bdi>{name}</bdi>, written: quantityText(t, s.leftQty, s.unit), field: `quantity:${s.id}`, label: t('count.supplyLabel', { supply: isolate(name) }), shown: s.leftQty };
              })}
            />
            <p className="m-0 text-muted">{t('count.leaveSupplies')}</p>
            <FormMessage />
            <SubmitButton className="self-start">{t('count.save')}</SubmitButton>
          </ActionForm>
        ) : (
          <>
            <p className="m-0 text-muted">{t('supplies.empty')}</p>
            <ButtonLink href="/stock/supplies/new" variant="primary" className="self-start">
              {t('supplies.new')}
            </ButtonLink>
          </>
        )}
      </Card>
    </>
  );
}
