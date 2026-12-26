import type { Metadata } from 'next';
import { getLocale, getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { ActionForm, FormMessage } from '@/components/forms/ActionForm';
import { CellField } from '@/components/forms/CellField';
import { SubmitButton } from '@/components/forms/fields';
import { ShelfList } from '@/components/modules/retail/ShelfList';
import { amountText, IN_REACH, nameOf } from '@/components/modules/retail/text';
import { AutoSelect } from '@/components/ui/AutoSelect';
import { BackLink } from '@/components/ui/BackLink';
import { Card } from '@/components/ui/Card';
import { PageHeader } from '@/components/ui/PageHeader';
import { managesProducts, sellsProducts } from '@/domain/modules/retail/access';
import { sizeName } from '@/domain/modules/retail/item';
import { GOODS_GROUPS, isGoodsGroup, type GoodsGroup } from '@/domain/modules/retail/ready';
import { localName } from '@/i18n/text';
import { countView } from '@/server/modules/retail/shelf';
import { requireModule } from '@/server/viewer';
import { takeInAction } from '../actions';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('retail'))('in.title') };
}

type Search = Partial<Record<'branch' | 'item', string | string[]>>;

/** What came to a branch without a purchase order, added to what is there; the owner may say what each cost (decision 497). */
export default async function TakeInPage({ searchParams }: { searchParams: Promise<Search> }) {
  const viewer = await requireModule('retail');
  if (!sellsProducts(viewer.role)) notFound();
  const search = await searchParams, one = (name: keyof Search) => (typeof search[name] === 'string' ? search[name] : '');
  const [view, locale, t, tf] = await Promise.all([countView(viewer, { branchId: one('branch') || null, itemId: one('item') || null }), getLocale(), getTranslations('retail'), getTranslations('retail.fields')]);
  const owner = managesProducts(viewer.role), vat = view.vat ? 'yes' : 'no', item = one('item') && view.items.length === 1 ? view.items[0]! : null;
  return (
    <>
      {item ? <BackLink href={`/products/${item.id}`} label={nameOf(item, locale)} /> : <BackLink href={`/products${view.branch ? `?branch=${view.branch.id}` : ''}`} label={t('title')} />}
      <PageHeader
        title={t('in.title')}
        subtitle={t('in.lead')}
        actions={
          view.branches.length > 1 ? (
            <form action="/products/in" method="get">
              {one('item') ? <input type="hidden" name="item" value={one('item')} /> : null}
              <AutoSelect name="branch" label={t('branch')} value={view.branch?.id ?? ''} options={view.branches.map((b) => ({ value: b.id, label: localName(locale, b.nameAr, b.nameEn) }))} />
            </form>
          ) : null
        }
      />
      {view.branch && view.items.length ? (
        <ActionForm action={takeInAction.bind(null, view.branch.id, item?.id ?? null)} className="flex flex-col gap-4 wide:max-w-[820px]">
          <ShelfList
            heads={{ name: t('count.columns.name'), written: t('columns.has'), counted: t('item.quantity') }}
            groups={Object.fromEntries(GOODS_GROUPS.map((g) => [g, t(`groups.${g}`)])) as Record<GoodsGroup, string>}
            items={view.items.map((i) => ({
              id: i.id, group: isGoodsGroup(i.group) ? i.group : 'other', name: nameOf(i, locale), names: `${i.nameAr} ${i.nameEn ?? ''}`,
              extra: owner ? { label: tf('costEach', { unit: i.unit, vat }), field: <CellField name={`cost:${i.id}`} label={`${tf('costEach', { unit: i.unit, vat })} · ${nameOf(i, locale)}`} /> } : undefined,
              rows: i.sizes.map((s) => ({
                key: s.id, label: s.label, code: s.code, written: s.known ? amountText(s.has, i.unit, locale) : t('count.never'),
                field: (
                  <span>
                    {i.unit === 'metre' ? <input type="hidden" name={`metre:${s.id}`} value="1" /> : null}
                    <CellField name={`came:${i.id}:${s.id}`} label={tf('came', { item: nameOf(sizeName(i, s.label), locale) })} />
                  </span>
                ),
              })),
            }))}
          />
          <FormMessage />
          <SubmitButton className={IN_REACH}>{tf('takeIn')}</SubmitButton>
        </ActionForm>
      ) : (
        <Card><p className="m-0 text-muted">{t('count.empty')}</p></Card>
      )}
    </>
  );
}
