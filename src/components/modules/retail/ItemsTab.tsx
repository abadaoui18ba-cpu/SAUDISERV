import Link from 'next/link';
import { AutoSelect } from '@/components/ui/AutoSelect';
import { ButtonLink } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Icon } from '@/components/ui/Icon';
import { Rows } from '@/components/ui/Rows';
import { SegLinks } from '@/components/ui/SegLinks';
import { localName } from '@/i18n/text';
import { ITEM_SHOWS, type ItemRow, type ItemShow, type ItemsView } from '@/server/modules/retail/items';
import { amountText, Brief, LINK, nameOf, priceText, STATE_INK, StateChip, type RetailT, type TabProps } from './text';

/** The items with their prices and what each branch has left of them, what is to be bought more of said first. */
export function ItemsTab({ view, show, owner, locale, t }: TabProps & { view: ItemsView; show: ItemShow; owner: boolean }) {
  if (!view.counts.all && !view.counts.gone) {
    return owner ? (
      <Card title={t('items.empty.title')}>
        <p className="m-0 max-w-[60ch] text-muted">{t('items.empty.body')}</p>
        <ButtonLink href="/products/new" variant="primary" className="self-start"><Icon name="plus" />{t('actions.new')}</ButtonLink>
      </Card>
    ) : (
      <Card><p className="m-0 text-muted">{t('items.empty.wait')}</p></Card>
    );
  }
  const href = (s: ItemShow) => `/products?${new URLSearchParams({ ...(s === 'all' ? {} : { show: s }), ...(view.branchId ? { branch: view.branchId } : {}) })}`.replace(/\?$/, '');
  const shows = ITEM_SHOWS.filter((s) => s === 'all' || s === show || view.counts[s] > 0);
  return (
    <>
      <div className="flex flex-wrap items-center gap-2.5">
        {shows.length > 1 ? <SegLinks label={t('show.label')} items={shows.map((s) => ({ key: s, href: href(s), current: s === show, label: t(`show.${s}`, { count: view.counts[s] }) }))} /> : null}
        {view.branches.length > 1 ? (
          <form action="/products" method="get" className="ms-auto max-wide:ms-0">
            {show !== 'all' ? <input type="hidden" name="show" value={show} /> : null}
            <AutoSelect name="branch" label={t('branch')} value={view.branchId ?? ''} options={[{ value: '', label: t('allBranches') }, ...view.branches.map((b) => ({ value: b.id, label: localName(locale, b.nameAr, b.nameEn) }))]} />
          </form>
        ) : null}
      </div>
      {view.items.length ? (
        <Rows
          label={t('tabs.items')}
          columns={[
            { key: 'item', head: t('columns.item') },
            { key: 'price', head: t('columns.price'), n: true },
            { key: 'has', head: t('columns.has') },
            { key: 'state', head: t('columns.state') },
          ]}
          rows={view.items.map((i) => ({
            key: i.id,
            name: (
              <>
                <Link href={`/products/${i.id}`} prefetch={false} className={LINK}>{nameOf(i, locale)}</Link>
                <small className="block text-[12.5px] font-normal text-muted">{t(`groups.${i.group}`)}</small>
              </>
            ),
            cells: [priceText(i.price, i.unit, locale, t), <Has key="has" item={i} locale={locale} t={t} />],
            chip: <StateChip sizes={i.sizes} active={i.active} t={t} />,
            brief: (
              <Brief
                name={<Link href={`/products/${i.id}`} prefetch={false} className={LINK}>{nameOf(i, locale)}</Link>}
                amount={priceText(i.price, i.unit, locale, t)}
                under={<Has item={i} locale={locale} t={t} />}
                chip={<StateChip sizes={i.sizes} active={i.active} t={t} />}
              />
            ),
          }))}
        />
      ) : (
        <Card><p className="m-0 text-muted">{t('items.none')}</p></Card>
      )}
    </>
  );
}

/** What is left of an item: its one figure, or each size's. */
function Has({ item, locale, t }: { item: ItemRow; locale: string; t: RetailT }) {
  const amount = (s: ItemRow['sizes'][number]) => (s.known ? amountText(s.has, item.unit, locale) : t('items.unknownHas'));
  const [only] = item.sizes;
  if (item.sizes.length === 1 && only?.label === null) return <span className={STATE_INK[only.state]}>{amount(only)}</span>;
  return (
    <span className="flex flex-wrap gap-x-3 gap-y-0.5">
      {item.sizes.map((s) => (
        <span key={s.id} className={`whitespace-nowrap ${STATE_INK[s.state]}`}>{t('items.sizeHas', { size: s.label ?? '—', amount: amount(s) })}</span>
      ))}
    </span>
  );
}
