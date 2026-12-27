import type { Metadata } from 'next';
import { getLocale, getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { ClothTab } from '@/components/modules/stock/ClothTab';
import { CountTab } from '@/components/modules/stock/CountTab';
import { CutTab } from '@/components/modules/stock/CutTab';
import { LogTab } from '@/components/modules/stock/LogTab';
import { OffcutsTab } from '@/components/modules/stock/OffcutsTab';
import { OwnTab } from '@/components/modules/stock/OwnTab';
import { PaceTab } from '@/components/modules/stock/PaceTab';
import { SuppliesTab } from '@/components/modules/stock/SuppliesTab';
import { ButtonLink } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import { PageHeader } from '@/components/ui/PageHeader';
import { SegLinks } from '@/components/ui/SegLinks';
import { keepsStock, stockTabs } from '@/domain/modules/stock/access';
import { requireModule } from '@/server/viewer';
import { recordShownAction } from './actions';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('stock'))('title') };
}

type Search = Partial<Record<'tab' | 'of' | 'before' | 'done', string | string[]>>;

/** The stock: a tab for each part of it that the viewer's role opens, its first one when none is asked for. */
export default async function StockPage({ searchParams }: { searchParams: Promise<Search> }) {
  const viewer = await requireModule('stock');
  const tabs = stockTabs(viewer.role);
  const [search, locale, t] = await Promise.all([searchParams, getLocale(), getTranslations('stock')]);
  // A tab of another role's is a page that isn't there.
  const tab = search.tab === undefined ? tabs[0] : tabs.find((x) => x === search.tab);
  if (!tab) notFound();
  const done = typeof search.done === 'string' && /^\d{1,9}$/.test(search.done) ? Number(search.done) : null;
  const at = { viewer, locale, t };
  return (
    <>
      <PageHeader
        title={t('title')}
        subtitle={t('lead')}
        actions={
          keepsStock(viewer.role) ? (
            // On a phone they stand over the cloths alone, and leave the other tabs their room.
            <div className={`flex flex-wrap gap-2 ${tab === 'cloth' ? '' : 'max-wide:hidden'}`}>
              <ButtonLink href="/stock/needs" variant="quiet">
                {t('cloth.needs')}
              </ButtonLink>
              <ButtonLink href="/stock/new">
                <Icon name="plus" />
                {t('cloth.new')}
              </ButtonLink>
              <ButtonLink href="/stock/rolls/new" variant="primary">
                <Icon name="truck" />
                {t('cloth.takeIn')}
              </ButtonLink>
            </div>
          ) : null
        }
      />
      <SegLinks label={t('tabs.label')} items={tabs.map((x) => ({ key: x, href: x === tabs[0] ? '/stock' : `/stock?tab=${x}`, current: x === tab, label: t(`tabs.${x}`) }))} />
      {tab === 'cloth' ? <ClothTab {...at} /> : null}
      {tab === 'cut' ? <CutTab {...at} record={(itemId, number) => recordShownAction.bind(null, itemId, number)} done={done} /> : null}
      {tab === 'supplies' ? <SuppliesTab {...at} done={done} /> : null}
      {tab === 'count' ? <CountTab {...at} /> : null}
      {tab === 'own' ? <OwnTab {...at} /> : null}
      {tab === 'log' ? <LogTab {...at} of={search.of === 'supplies' ? 'supplies' : 'cloth'} before={typeof search.before === 'string' ? search.before : null} /> : null}
      {tab === 'offcuts' ? <OffcutsTab {...at} /> : null}
      {tab === 'pace' ? <PaceTab {...at} /> : null}
    </>
  );
}
