import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { DesignCard } from '@/components/studio/DesignCard';
import { Avatar } from '@/components/ui/Avatar';
import { buttonClass, ButtonLink } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Icon } from '@/components/ui/Icon';
import { maskedMobile, newCustomerHref } from '@/domain/customer';
import { searchCustomers } from '@/server/customers';
import { DESIGN_LIST_LIMIT, studioLists, type DesignListItem } from '@/server/designs';
import { requireSection } from '@/server/viewer';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('studio'))('title') };
}

type Param = string | string[] | undefined;
const one = (value: Param) => (typeof value === 'string' ? value : '');

/**
 * The studio's start: find the customer to design for, and the designs on the go and the
 * latest approved ones.
 */
export default async function StudioPage({ searchParams }: { searchParams: Promise<{ q?: Param }> }) {
  const viewer = await requireSection('studio');
  const query = one((await searchParams).q).trim().slice(0, 100);
  const [lists, found, t, tc] = await Promise.all([studioLists(viewer), searchCustomers(viewer, query), getTranslations('studio'), getTranslations('customers')]);

  return (
    <>
      <Card title={t('start.title')} titleId="start">
        <p className="m-0 text-muted">{t('start.lead')}</p>
        <form action="/studio#start" method="get" role="search" className="flex min-w-0 gap-2">
          <label className="relative flex min-w-0 flex-1 items-center">
            <span className="sr-only">{tc('search.label')}</span>
            <Icon name="search" className="pointer-events-none absolute start-3 text-muted" />
            <input
              type="search"
              name="q"
              defaultValue={query}
              placeholder={tc('search.placeholder')}
              autoComplete="off"
              enterKeyHint="search"
              maxLength={100}
              className="min-h-11 w-full min-w-0 rounded-full border border-line bg-surface ps-10 pe-4 text-ink placeholder:text-muted"
            />
          </label>
          <button type="submit" className={buttonClass('secondary')}>
            {tc('search.submit')}
          </button>
        </form>
        <h3 className="m-0 text-[13px] font-bold text-muted">{query ? tc('list.results') : tc('list.recent')}</h3>
        {found.items.length ? (
          <ul className="m-0 grid list-none grid-cols-[repeat(auto-fill,minmax(min(100%,260px),1fr))] gap-1 p-0">
            {found.items.map((c) => (
              <li key={c.id}>
                <Link
                  href={`/studio/new?customer=${c.id}`}
                  prefetch={false}
                  className="flex min-h-12 items-center gap-2.5 rounded-lg px-2 py-2 text-ink no-underline hover:bg-surface-2"
                >
                  <Avatar name={c.name} />
                  <span className="flex min-w-0 flex-1 flex-col">
                    <b dir="auto" className="truncate font-semibold">
                      {c.name}
                    </b>
                    <small className="text-[12.5px] whitespace-nowrap text-muted">{c.mobileTail ? <bdi dir="ltr">{maskedMobile(c.mobileTail)}</bdi> : tc('list.noPhone')}</small>
                  </span>
                  <Icon name="next" size={16} className="text-muted rtl:-scale-x-100" />
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="m-0 text-muted">{query ? tc('list.none') : tc('list.empty')}</p>
        )}
        <ButtonLink href={newCustomerHref(query)} size="sm" className="self-start">
          <Icon name="plus" size={16} />
          {t('start.addCustomer')}
        </ButtonLink>
      </Card>

      <DesignList title={t('lists.open')} id="open" empty={t('lists.openEmpty')} items={lists.open} more={lists.open.length >= DESIGN_LIST_LIMIT ? t('lists.more', { count: DESIGN_LIST_LIMIT }) : null} />
      <DesignList title={t('lists.approved')} id="approved" empty={t('lists.approvedEmpty')} items={lists.approved} more={null} />
    </>
  );
}

function DesignList({ title, id, empty, items, more }: { title: string; id: string; empty: string; items: DesignListItem[]; more: string | null }) {
  return (
    <Card title={title} titleId={id}>
      {items.length ? (
        <ul className="m-0 grid list-none grid-cols-[repeat(auto-fill,minmax(min(100%,250px),1fr))] gap-2.5 p-0">
          {items.map((d) => (
            <li key={d.id} className="min-w-0">
              <DesignCard design={d} />
            </li>
          ))}
        </ul>
      ) : (
        <p className="m-0 text-muted">{empty}</p>
      )}
      {more ? <p className="m-0 text-[12.5px] text-muted">{more}</p> : null}
    </Card>
  );
}
