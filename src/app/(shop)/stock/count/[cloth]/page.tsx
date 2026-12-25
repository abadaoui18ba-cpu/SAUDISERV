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
import { countList } from '@/server/modules/stock/counts';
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
  const [cloths, locale, t] = await Promise.all([countList(viewer), getLocale(), getTranslations('stock')]);
  const cloth = cloths.find((c) => c.id === id);
  if (!cloth) notFound();
  return (
    <>
      <BackLink href="/stock?tab=count" label={t('count.back')} />
      <PageHeader title={t('count.title', { cloth: isolate(localName(locale, cloth.nameAr, cloth.nameEn)) })} subtitle={t('count.how')} />
      {cloth.unsaid ? <Note tone="late">{t('count.waits', { count: cloth.unsaid })}</Note> : null}
      <Card>
        <ActionForm action={countClothAction.bind(null, cloth.id)} className="flex flex-col gap-4">
          <CountRows
            heads={{ name: t('columns.roll'), written: t('columns.inSystem'), counted: t('columns.measured') }}
            rows={cloth.rolls.map((r) => ({
              key: String(r.number),
              name: (
                <>
                  {t('roll', { number: r.number })}
                  {r.lot ? <small className="block text-[12.5px] font-normal text-muted">{t('lot', { lot: isolate(r.lot) })}</small> : null}
                </>
              ),
              written: formatMetres(r.leftCm, locale),
              field: `metres:${r.number}`,
              label: t('count.fieldLabel', { number: r.number }),
              shown: r.leftCm,
            }))}
          />
          <p className="m-0 text-muted">{t('count.leave')}</p>
          <FormMessage />
          <SubmitButton className="self-start">{t('count.save')}</SubmitButton>
        </ActionForm>
      </Card>
    </>
  );
}
