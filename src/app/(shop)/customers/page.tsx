import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { redirect } from 'next/navigation';
import { CustomerList } from '@/components/customers/CustomerList';
import { SearchBox } from '@/components/customers/SearchBox';
import { ButtonLink } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Icon } from '@/components/ui/Icon';
import { Note } from '@/components/ui/Note';
import { newCustomerHref } from '@/domain/customer';
import { LIST_LIMIT, searchCustomers } from '@/server/customers';
import { requireSection } from '@/server/viewer';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('customers'))('title') };
}

type Props = { searchParams: Promise<{ q?: string | string[]; deleted?: string }> };

/** Customers and measurements: the counter types a number or a name (brief rule 1). */
export default async function CustomersPage({ searchParams }: Props) {
  const viewer = await requireSection('customers');
  const params = await searchParams;
  const query = typeof params.q === 'string' ? params.q.trim().slice(0, 100) : '';
  const [result, t] = await Promise.all([searchCustomers(viewer, query), getTranslations('customers')]);
  // A whole number opens that customer.
  if (result.exactId) redirect(`/customers/${result.exactId}?q=${encodeURIComponent(query)}`);

  return (
    <>
      {params.deleted === '1' || params.deleted === 'kept' ? (
        <p role="status" className="m-0 rounded-[10px] bg-good-bg px-3 py-2 font-semibold text-good">
          {t(params.deleted === 'kept' ? 'delete.doneKept' : 'delete.done')}
        </p>
      ) : null}
      <SearchBox query={query} autoFocus />
      {result.query.kind === 'mobile' ? (
        <Note tone="late">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <b>{t('search.notFound')}</b>
            <ButtonLink href={newCustomerHref(query)} variant="primary" size="sm">
              <Icon name="plus" size={16} />
              {t('search.create')}
            </ButtonLink>
          </div>
        </Note>
      ) : null}
      {/* A whole number nobody has: the note above says so and offers the new customer. */}
      {result.query.kind === 'mobile' && !result.items.length ? null : (
        <Card title={query ? t('list.results') : t('list.recent')} titleId="customer-list">
          {result.items.length ? (
            <CustomerList items={result.items} query={query} />
          ) : (
            <p className="m-0 text-muted">{query ? t('list.none') : t('list.empty')}</p>
          )}
          {result.more ? <p className="m-0 text-[12.5px] text-muted">{t('list.more', { count: LIST_LIMIT })}</p> : null}
        </Card>
      )}
    </>
  );
}
