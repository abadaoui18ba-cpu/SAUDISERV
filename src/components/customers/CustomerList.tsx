import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { Avatar } from '@/components/ui/Avatar';
import { Chip } from '@/components/ui/Chip';
import { maskedMobile } from '@/domain/customer';
import type { CustomerListItem } from '@/server/customers';

/** The link to a customer, keeping the search the list came from. */
export const customerHref = (id: string, query: string) => `/customers/${id}${query ? `?q=${encodeURIComponent(query)}` : ''}`;

/** Customers as the prototype lists them: initials, name, the masked number and VIP. */
export async function CustomerList({ items, query, selectedId }: { items: CustomerListItem[]; query: string; selectedId?: string }) {
  const t = await getTranslations('customers');
  return (
    <ul className="m-0 flex list-none flex-col gap-0.5 p-0">
      {items.map((c) => (
        <li key={c.id}>
          <Link
            href={customerHref(c.id, query)}
            // Opening a customer is logged (brief section 7); only a real visit counts.
            prefetch={false}
            aria-current={c.id === selectedId ? 'page' : undefined}
            className="flex min-h-12 items-center gap-2.5 rounded-lg border-s-[3px] border-transparent px-2 py-2 text-ink no-underline hover:bg-surface-2 aria-[current=page]:border-tape aria-[current=page]:bg-surface-2"
          >
            <Avatar name={c.name} />
            <span className="flex min-w-0 flex-1 flex-col">
              <b dir="auto" className="w-fit max-w-full truncate font-semibold">
                {c.name}
              </b>
              <small className="text-[12.5px] whitespace-nowrap text-muted">{c.mobileTail ? <bdi dir="ltr">{maskedMobile(c.mobileTail)}</bdi> : t('list.noPhone')}</small>
            </span>
            {/* As in the prototype, only VIP: the customer's page says it is a company. */}
            {c.vip ? <Chip tone="tape">VIP</Chip> : null}
          </Link>
        </li>
      ))}
    </ul>
  );
}
