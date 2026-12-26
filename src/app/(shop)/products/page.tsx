import type { Metadata } from 'next';
import { getLocale, getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import type { ReactNode } from 'react';
import { EarnedTab } from '@/components/modules/retail/EarnedTab';
import { ItemsTab } from '@/components/modules/retail/ItemsTab';
import { SalesTab } from '@/components/modules/retail/SalesTab';
import { ButtonLink } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import { Note } from '@/components/ui/Note';
import { PageHeader } from '@/components/ui/PageHeader';
import { SegLinks } from '@/components/ui/SegLinks';
import { managesProducts, productTabs } from '@/domain/modules/retail/access';
import { PAYMENT_METHODS } from '@/domain/order';
import { earnedView } from '@/server/modules/retail/earned';
import { isItemShow, itemsView } from '@/server/modules/retail/items';
import { salesView } from '@/server/modules/retail/sales';
import { requireModule } from '@/server/viewer';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('retail'))('title') };
}

type Search = Partial<Record<'tab' | 'show' | 'branch' | 'month' | 'q' | 'before' | 'done' | 'n' | 'differed', string | string[]>>;

/** What a shop sells beside what it makes: its items with what is left of them, its sales at the counter, and what they earned. */
export default async function ProductsPage({ searchParams }: { searchParams: Promise<Search> }) {
  const viewer = await requireModule('retail');
  const tabs = productTabs(viewer.role);
  const [search, locale, t] = await Promise.all([searchParams, getLocale(), getTranslations('retail')]);
  const tab = search.tab === undefined ? tabs[0] : tabs.find((x) => x === search.tab);
  if (!tab) notFound();
  const one = (name: keyof Search) => (typeof search[name] === 'string' ? search[name] : ''), whole = (name: keyof Search) => (/^\d{1,9}$/.test(one(name)) ? Number(one(name)) : null);
  const owner = managesProducts(viewer.role), branchId = one('branch') || null, at = { locale, t };
  let body: ReactNode;
  switch (tab) {
    case 'items': {
      const show = isItemShow(one('show')) ? (one('show') as Parameters<typeof itemsView>[1]['show']) : 'all';
      body = <ItemsTab {...at} view={await itemsView(viewer, { show, branchId })} show={show} owner={owner} />;
      break;
    }
    case 'sales': {
      const to = await getTranslations('orders');
      body = <SalesTab {...at} view={await salesView(viewer, { branchId, typed: one('q').slice(0, 100), before: whole('before') })} typed={one('q').slice(0, 100)} methods={Object.fromEntries(PAYMENT_METHODS.map((m) => [m, to(`methods.${m}`)]))} />;
      break;
    }
    default:
      body = <EarnedTab {...at} view={await earnedView(viewer, { month: one('month'), branchId })} />;
  }
  const done = one('done');
  return (
    <>
      <PageHeader
        title={t('title')}
        subtitle={t('lead')}
        actions={
          // On a phone what is done most comes first, and a tab that is only read has none of them.
          <div className={`flex flex-wrap gap-2 ${tab === 'earned' ? 'max-wide:hidden' : ''}`}>
            {tab === 'items' ? <ButtonLink href={`/products/count${branchId ? `?branch=${branchId}` : ''}`} variant="quiet" className="max-wide:order-3">{t('actions.count')}</ButtonLink> : null}
            {tab === 'items' ? <ButtonLink href={`/products/in${branchId ? `?branch=${branchId}` : ''}`} variant="quiet" className="max-wide:order-4"><Icon name="truck" />{t('actions.in')}</ButtonLink> : null}
            {owner ? <ButtonLink href="/products/new" className={tab === 'items' ? 'max-wide:order-2' : 'max-wide:hidden'}><Icon name="plus" />{t('actions.new')}</ButtonLink> : null}
            <ButtonLink href="/products/sell" variant="primary" className="max-wide:order-1"><Icon name="store" />{t('actions.sell')}</ButtonLink>
          </div>
        }
      />
      <SegLinks label={t('tabs.label')} items={tabs.map((x) => ({ key: x, href: x === tabs[0] ? '/products' : `/products?tab=${x}`, current: x === tab, label: t(`tabs.${x}`) }))} />
      {done === 'counted' ? <Note tone="good" icon="check"><span role="status">{t('done.counted', { count: whole('n') ?? 0, differed: whole('differed') ?? 0 })}</span></Note> : null}
      {done === 'in' ? <Note tone="good" icon="check"><span role="status">{t('done.in')}</span></Note> : null}
      {body}
    </>
  );
}
