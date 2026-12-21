import type { Metadata } from 'next';
import { getLocale, getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { Pager, SearchBox } from '@/components/admin/parts';
import { ShopTable } from '@/components/admin/ShopTable';
import { countText } from '@/components/leads/text';
import { buttonClass } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Chip } from '@/components/ui/Chip';
import { Icon } from '@/components/ui/Icon';
import { PageHeader } from '@/components/ui/PageHeader';
import { SegLinks } from '@/components/ui/SegLinks';
import { pageOf, SHOP_FILTERS, shopFilterOf, type ShopFilter } from '@/domain/admin';
import { localName } from '@/i18n/text';
import { listShops } from '@/server/admin/shops';
import { requireAdmin } from '@/server/admins';
import { packById } from '@/server/subscription';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('admin.shops'))('title') };
}

type Param = string | string[] | undefined;
const one = (value: Param) => (Array.isArray(value) ? value[0] : value);

/** The list's address for a filter, a search, a plan and a page; `path` is the list's, or its CSV file's. */
function shopsHref(filter: ShopFilter, q: string, plan: string | null, page = 1, path = '/admin/shops'): string {
  const params = new URLSearchParams();
  if (filter !== 'all') params.set('filter', filter);
  if (q) params.set('q', q);
  if (plan) params.set('plan', plan);
  if (page > 1) params.set('page', String(page));
  const query = params.toString();
  return query ? `${path}?${query}` : path;
}

/**
 * Every shop on Khayt (decision 279), newest first: a filter, a search on the shop's and its
 * owner's names, address and number, the shops on one plan (from the plans' list, decision 319),
 * and the list as a spreadsheet file.
 */
export default async function AdminShopsPage({ searchParams }: { searchParams: Promise<{ filter?: Param; q?: Param; page?: Param; plan?: Param }> }) {
  await requireAdmin();
  const search = await searchParams;
  const filter = shopFilterOf(one(search.filter));
  const q = (one(search.q) ?? '').trim().slice(0, 200);
  const page = pageOf(one(search.page));
  const now = new Date();
  const [t, locale, pack] = await Promise.all([getTranslations('admin'), getLocale(), packById(one(search.plan) ?? null)]);
  const plan = pack?.id ?? null;
  const list = await listShops({ filter, search: q, page, pack: plan }, now);

  return (
    <>
      <PageHeader
        title={t('shops.title')}
        subtitle={t('shops.lead')}
        actions={
          // A plain link: a prefetch would make the file.
          <a href={shopsHref(filter, q, plan, 1, '/admin/shops/export')} className={buttonClass('secondary')}>
            <Icon name="download" size={16} />
            {t('shops.export')}
          </a>
        }
      />
      <SearchBox action="/admin/shops" label={t('shops.searchLabel')} hint={t('shops.searchHint')} value={q} filter={filter} plan={plan} />
      {pack ? (
        <p className="m-0 flex flex-wrap items-center gap-2">
          <Chip tone="info">{t('shops.onPack', { plan: localName(locale, pack.nameAr, pack.nameEn) })}</Chip>
          <Link href={shopsHref(filter, q, null)} className="text-[13.5px] font-semibold text-info underline underline-offset-[3px]">
            {t('shops.allPacks')}
          </Link>
        </p>
      ) : null}
      <SegLinks
        label={t('shops.filters.label')}
        items={SHOP_FILTERS.map((f) => ({
          key: f,
          href: shopsHref(f, q, plan),
          current: f === filter,
          label: (
            <>
              {t(`shops.filters.${f}`)}
              <span className="text-[12px] font-normal [font-variant-numeric:tabular-nums]">{countText(list.counts[f])}</span>
            </>
          ),
        }))}
      />
      <Card title={t('shops.list.count', { count: list.total })} titleId="admin-shops">
        {list.rows.length === 0 ? <p className="m-0 text-muted">{t('shops.list.empty')}</p> : <ShopTable rows={list.rows} label={t('shops.list.label')} now={now} />}
      </Card>
      <Pager page={page} newer={page > 1 ? shopsHref(filter, q, plan, page - 1) : null} older={list.more ? shopsHref(filter, q, plan, page + 1) : null} />
    </>
  );
}
