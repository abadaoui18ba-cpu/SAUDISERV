import type { Metadata } from 'next';
import { getLocale, getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { ActionForm, FormMessage } from '@/components/forms/ActionForm';
import { SubmitButton, TextField } from '@/components/forms/fields';
import { ComingList } from '@/components/modules/stock/Coming';
import { SupplyForm } from '@/components/modules/stock/SupplyForm';
import { quantityText } from '@/components/modules/stock/text';
import { BackLink } from '@/components/ui/BackLink';
import { Card } from '@/components/ui/Card';
import { Note } from '@/components/ui/Note';
import { PageHeader } from '@/components/ui/PageHeader';
import type { SupplyUnit } from '@/domain/amounts';
import { riyadhDay } from '@/domain/calendar';
import { opensModule } from '@/domain/modules';
import { keepsStock } from '@/domain/modules/stock/access';
import { localName } from '@/i18n/text';
import { supplyFields } from '@/server/modules/stock/supplies';
import { requireModule } from '@/server/viewer';
import { addSupplyAction, saveSupplyAction } from '../../actions';

const DONE = ['added', 'saved', 'received'] as const;

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('stock.supplies'))('title') };
}

/** A supply: more of it that came in, and its details. */
export default async function SupplyPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ done?: string | string[] }> }) {
  const viewer = await requireModule('stock');
  if (!keepsStock(viewer.role)) notFound();
  const { id } = await params;
  const [s, search, locale, t, to] = await Promise.all([supplyFields(viewer, id), searchParams, getLocale(), getTranslations('stock'), getTranslations('orders')]);
  if (!s) notFound();
  const done = DONE.find((d) => d === search.done);
  return (
    <>
      <BackLink href="/stock?tab=supplies" label={t('supplies.back')} />
      <PageHeader title={localName(locale, s.nameAr, s.nameEn || null)} subtitle={`${t('supplies.left')}: ${quantityText(t, s.leftQty, s.unit as SupplyUnit)}`} />
      {done ? (
        <Note tone="good" icon="check">
          <span role="status">{t(`supplies.${done}`)}</span>
        </Note>
      ) : null}
      {s.coming.length ? (
        <Card title={t('coming.title')}>
          <ComingList
            coming={s.coming} opens={opensModule(viewer.role, 'buy')} today={riyadhDay(new Date())} locale={locale} t={t} to={to}
            text={(x) => (x.quantity === null ? t('coming.packs', { count: x.count }) : quantityText(t, x.quantity, s.unit as SupplyUnit))}
          />
          {opensModule(viewer.role, 'buy') ? <p className="m-0 text-[12.5px] text-muted">{t('coming.receive')}</p> : null}
        </Card>
      ) : null}
      <Card title={t('supplies.addTitle')}>
        <ActionForm action={addSupplyAction.bind(null, s.id)} className="flex flex-col gap-3">
          <TextField name="more" label={t('supplies.addField')} inputMode="decimal" dir="ltr" autoComplete="off" maxLength={12} className="max-w-[240px]" />
          <FormMessage />
          <SubmitButton className="self-start">{t('supplies.addSubmit')}</SubmitButton>
        </ActionForm>
      </Card>
      <Card title={t('supplies.editTitle')}>
        <SupplyForm action={saveSupplyAction.bind(null, s.id)} value={s} />
      </Card>
    </>
  );
}
