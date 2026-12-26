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
import { Note } from '@/components/ui/Note';
import { PageHeader } from '@/components/ui/PageHeader';
import { sellsProducts } from '@/domain/modules/retail/access';
import { sizeName } from '@/domain/modules/retail/item';
import { GOODS_GROUPS, isGoodsGroup, type GoodsGroup } from '@/domain/modules/retail/ready';
import { formatDate } from '@/i18n/format';
import { localName } from '@/i18n/text';
import { countView } from '@/server/modules/retail/shelf';
import { requireModule } from '@/server/viewer';
import { countAction } from '../actions';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('retail'))('count.title') };
}

type Search = Partial<Record<'branch' | 'item' | 'done' | 'n', string | string[]>>;

/** Counts what is on a branch's shelves, or what there is of one item; what is left empty isn't touched (decision 490). */
export default async function CountPage({ searchParams }: { searchParams: Promise<Search> }) {
  const viewer = await requireModule('retail');
  if (!sellsProducts(viewer.role)) notFound();
  const search = await searchParams, one = (name: keyof Search) => (typeof search[name] === 'string' ? search[name] : '');
  const [view, locale, t] = await Promise.all([countView(viewer, { branchId: one('branch') || null, itemId: one('item') || null }), getLocale(), getTranslations('retail')]);
  const added = one('done') === 'added' && /^\d{1,3}$/.test(one('n')) ? Number(one('n')) : null;
  const item = one('item') && view.items.length === 1 ? view.items[0]! : null;
  const heads = { name: t('count.columns.name'), written: t('count.columns.written'), counted: t('count.columns.counted') };
  return (
    <>
      {item ? <BackLink href={`/products/${item.id}`} label={nameOf(item, locale)} /> : <BackLink href={`/products${view.branch ? `?branch=${view.branch.id}` : ''}`} label={t('title')} />}
      <PageHeader
        title={t('count.title')}
        subtitle={t('count.lead')}
        actions={
          view.branches.length > 1 ? (
            <form action="/products/count" method="get">
              {one('item') ? <input type="hidden" name="item" value={one('item')} /> : null}
              <AutoSelect name="branch" label={t('branch')} value={view.branch?.id ?? ''} options={view.branches.map((b) => ({ value: b.id, label: localName(locale, b.nameAr, b.nameEn) }))} />
            </form>
          ) : null
        }
      />
      {added !== null ? <Note tone="good" icon="check"><span role="status">{t('done.added', { count: added })}</span></Note> : null}
      {view.branch && view.items.length ? (
        <ActionForm action={countAction.bind(null, view.branch.id, item?.id ?? null)} className="flex flex-col gap-4 wide:max-w-[820px]">
          <ShelfList
            heads={heads}
            groups={Object.fromEntries(GOODS_GROUPS.map((g) => [g, t(`groups.${g}`)])) as Record<GoodsGroup, string>}
            items={view.items.map((i) => {
              const counted = i.sizes.map((s) => (s.countedAt ? t('count.countedOn', { date: formatDate(s.countedAt, locale) }) : null));
              // Said once when all its sizes were counted the same day.
              const same = new Set(counted).size === 1 ? counted[0]! : null;
              return {
                id: i.id, group: isGoodsGroup(i.group) ? i.group : 'other', name: nameOf(i, locale), names: `${i.nameAr} ${i.nameEn ?? ''}`, note: same,
                rows: i.sizes.map((s, at) => ({
                  key: s.id, label: s.label, code: s.code, under: same ? null : counted[at],
                  written: s.known ? amountText(s.has, i.unit, locale) : t('count.never'),
                  field: (
                    <span>
                      <input type="hidden" name={`shown:${s.id}`} value={s.has} />
                      {i.unit === 'metre' ? <input type="hidden" name={`metre:${s.id}`} value="1" /> : null}
                      <CellField name={`quantity:${s.id}`} label={t('count.label', { item: nameOf(sizeName(i, s.label), locale) })} />
                    </span>
                  ),
                })),
              };
            })}
          />
          <FormMessage />
          <SubmitButton className={IN_REACH}>{t('count.save')}</SubmitButton>
        </ActionForm>
      ) : (
        <Card><p className="m-0 text-muted">{t('count.empty')}</p></Card>
      )}
    </>
  );
}
