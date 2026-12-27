import type { Metadata } from 'next';
import { getLocale, getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { ActionForm, FormMessage } from '@/components/forms/ActionForm';
import { SubmitButton } from '@/components/forms/fields';
import { CountRows } from '@/components/modules/stock/CountRows';
import { BackLink } from '@/components/ui/BackLink';
import { Card } from '@/components/ui/Card';
import { Note } from '@/components/ui/Note';
import { PageHeader } from '@/components/ui/PageHeader';
import { keepsStock } from '@/domain/modules/stock/access';
import { formatMetres } from '@/i18n/format';
import { isolate, localName } from '@/i18n/text';
import { countPage } from '@/server/modules/stock/counts';
import { requireModule } from '@/server/viewer';
import { countClothAction } from '../../actions';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('stock'))('tabs.count') };
}

/** Counts a cloth: what is left on each of its rolls, measured on the shelf. */
export default async function CountClothPage({ params }: { params: Promise<{ cloth: string }> }) {
  const viewer = await requireModule('stock');
  if (!keepsStock(viewer.role)) notFound();
  const { cloth: id } = await params;
  const [cloth, locale, t] = await Promise.all([countPage(viewer, id), getLocale(), getTranslations('stock')]);
  if (!cloth) notFound();
  const heads = { name: t('columns.roll'), written: t('columns.inSystem'), counted: t('columns.measured') };
  const row = (r: { number: number; lot: string | null }, leftCm: number) => ({
    key: String(r.number),
    name: (
      <>
        {t('roll', { number: r.number })}
        {r.lot ? <small className="block text-[12.5px] font-normal text-muted">{t('lot', { lot: isolate(r.lot) })}</small> : null}
      </>
    ),
    written: formatMetres(leftCm, locale),
    field: `metres:${r.number}`,
    label: t('count.fieldLabel', { number: r.number }),
    shown: leftCm,
  });
  return (
    <>
      <BackLink href="/stock?tab=count" label={t('count.back')} />
      <PageHeader title={t('count.title', { cloth: isolate(localName(locale, cloth.nameAr, cloth.nameEn)) })} subtitle={t('count.how')} />
      {cloth.unsaid ? <Note tone="late">{t('count.waits', { count: cloth.unsaid })}</Note> : null}
      {cloth.atTable ? <Note tone="late">{t('count.atTable', { count: cloth.atTable })}</Note> : null}
      <Card>
        <ActionForm action={countClothAction.bind(null, cloth.id)} className="flex flex-col gap-4">
          {cloth.rolls.length ? (
            <>
              <CountRows heads={heads} rows={cloth.rolls.map((r) => row(r, r.leftCm))} />
              <p className="m-0 text-muted">{t('count.leave')}</p>
            </>
          ) : (
            <p className="m-0 text-muted">{t('count.nothing')}</p>
          )}
          {cloth.finished.length ? (
            <details>
              <summary className="inline-flex min-h-[34px] cursor-pointer items-center font-semibold text-ink underline underline-offset-4 max-wide:min-h-11">{t('count.finished', { count: cloth.finished.length })}</summary>
              <p className="m-0 mt-1 mb-2 text-muted">{t('count.finishedLead')}</p>
              <CountRows heads={heads} rows={cloth.finished.map((r) => row(r, 0))} />
            </details>
          ) : null}
          <FormMessage />
          <SubmitButton className="self-start">{t('count.save')}</SubmitButton>
        </ActionForm>
      </Card>
    </>
  );
}
