import type { Metadata } from 'next';
import { getLocale, getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { BillsTab } from '@/components/modules/buy/BillsTab';
import { NeedTab } from '@/components/modules/buy/NeedTab';
import { OrdersTab } from '@/components/modules/buy/OrdersTab';
import { RecordTab } from '@/components/modules/buy/RecordTab';
import { SuppliersTab } from '@/components/modules/buy/SuppliersTab';
import { ButtonLink } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import { Note } from '@/components/ui/Note';
import { PageHeader } from '@/components/ui/PageHeader';
import { SegLinks } from '@/components/ui/SegLinks';
import { buys, buyTabs } from '@/domain/modules/buy/access';
import { moduleRunning } from '@/server/modules/gate';
import { withTenant } from '@/server/tenant';
import { requireModule } from '@/server/viewer';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('buy'))('title') };
}

type Search = Partial<Record<'tab' | 'before' | 'done', string | string[]>>;

/** Purchasing: a tab for each part of it that the viewer's role opens. What to order comes from the stock and the products, so it needs one of them. */
export default async function PurchasingPage({ searchParams }: { searchParams: Promise<Search> }) {
  const viewer = await requireModule('buy');
  const [search, locale, t, { stock, retail }] = await Promise.all([
    searchParams, getLocale(), getTranslations('buy'), withTenant(viewer.tenantId, async (tx) => ({ stock: await moduleRunning(tx, 'stock'), retail: await moduleRunning(tx, 'retail') })),
  ]);
  const tabs = buyTabs(viewer.role).filter((x) => x !== 'need' || stock || retail);
  // A tab of another role's is a page that isn't there.
  const tab = search.tab === undefined ? tabs[0] : tabs.find((x) => x === search.tab);
  if (!tab) notFound();
  const before = typeof search.before === 'string' ? search.before : null;
  const at = { viewer, locale, t };
  return (
    <>
      <PageHeader
        title={t('title')}
        subtitle={t(stock ? 'lead' : 'leadPlain')}
        actions={
          buys(viewer.role) ? (
            // On a phone it stands over the orders alone, and leaves the other tabs their room.
            <ButtonLink href="/purchasing/orders/new" variant="primary" className={tab === 'orders' || tab === 'need' ? '' : 'max-wide:hidden'}>
              <Icon name="plus" />
              {t('orders.new')}
            </ButtonLink>
          ) : null
        }
      />
      <SegLinks label={t('tabs.label')} items={tabs.map((x) => ({ key: x, href: x === tabs[0] ? '/purchasing' : `/purchasing?tab=${x}`, current: x === tab, label: t(`tabs.${x}`) }))} />
      {search.done === 'billRemoved' ? (
        <Note tone="good" icon="check">
          <span role="status">{t('bill.removed')}</span>
        </Note>
      ) : null}
      {tab === 'orders' ? <OrdersTab {...at} before={before !== null && /^\d{1,9}$/.test(before) ? Number(before) : null} /> : null}
      {tab === 'need' ? <NeedTab {...at} /> : null}
      {tab === 'bills' ? <BillsTab {...at} before={before} /> : null}
      {tab === 'suppliers' ? <SuppliersTab {...at} /> : null}
      {tab === 'record' ? <RecordTab {...at} /> : null}
    </>
  );
}
