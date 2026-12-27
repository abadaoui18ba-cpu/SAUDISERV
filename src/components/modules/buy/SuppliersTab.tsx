import Link from 'next/link';
import { ButtonLink } from '@/components/ui/Button';
import { Card, DefinitionList } from '@/components/ui/Card';
import { Chip } from '@/components/ui/Chip';
import { Icon } from '@/components/ui/Icon';
import { formatMoney } from '@/i18n/format';
import { isolate, ltr } from '@/i18n/text';
import { supplierList } from '@/server/modules/buy/suppliers';
import type { Viewer } from '@/server/permissions';
import { creditText, LINK, nameOf, type TabProps } from './text';

/** Who the shop buys from, with how each is paid and what it is owed. */
export async function SuppliersTab({ viewer, locale, t }: TabProps & { viewer: Viewer }) {
  const suppliers = await supplierList(viewer);
  return (
    <>
      <div className="flex flex-wrap items-center gap-2.5">
        <p className="m-0 min-w-0 flex-[1_1_280px] text-muted">{t('suppliers.how')}</p>
        <ButtonLink href="/purchasing/suppliers/new" variant={suppliers.length ? 'secondary' : 'primary'}>
          <Icon name="plus" />
          {t('suppliers.new')}
        </ButtonLink>
      </div>
      {suppliers.length ? (
        <ul className="m-0 grid list-none grid-cols-[repeat(auto-fill,minmax(min(100%,300px),1fr))] gap-3 p-0">
          {suppliers.map((s) => (
            <li key={s.id} className="flex">
              <Card
                className="w-full"
                title={
                  <Link href={`/purchasing/suppliers/${s.id}`} prefetch={false} className={LINK}>
                    {nameOf(s, locale)}
                  </Link>
                }
                actions={s.late ? <Chip tone="bad">{t('late')}</Chip> : s.active ? null : <Chip>{t('suppliers.off')}</Chip>}
              >
                {s.sells ? <p className="m-0 text-muted">{s.sells}</p> : null}
                <DefinitionList
                  items={[
                    ...(s.place ? [{ key: 'place', term: t('suppliers.place'), value: <bdi>{s.place}</bdi> }] : []),
                    ...(s.person || s.mobile ? [{ key: 'person', term: t('suppliers.contact'), value: [s.person ? isolate(s.person) : null, s.mobile ? ltr(s.mobile) : null].filter(Boolean).join(' · ') }] : []),
                    { key: 'terms', term: t('suppliers.terms'), value: creditText(t, s.creditDays) },
                    { key: 'orders', term: t('tabs.orders'), value: s.orders },
                    s.ahead && !s.owed ? { key: 'ahead', term: t('suppliers.ahead'), value: formatMoney(s.ahead, locale) } : { key: 'owed', term: t('suppliers.owed'), value: <span className={s.late ? 'text-bad' : undefined}>{formatMoney(s.owed, locale)}</span> },
                  ]}
                />
                <div className="mt-auto flex flex-wrap gap-2">
                  <ButtonLink href={`/purchasing/suppliers/${s.id}`} size="sm" prefetch={false} aria-label={`${t('suppliers.statement')}: ${nameOf(s, locale)}`}>
                    {t('suppliers.statement')}
                  </ButtonLink>
                  {s.active ? (
                    <ButtonLink href={`/purchasing/orders/new?supplier=${s.id}`} size="sm" prefetch={false} aria-label={`${t('orders.new')}: ${nameOf(s, locale)}`}>
                      {t('orders.new')}
                    </ButtonLink>
                  ) : null}
                </div>
              </Card>
            </li>
          ))}
        </ul>
      ) : (
        <Card>
          <p className="m-0 text-muted">{t('suppliers.empty')}</p>
        </Card>
      )}
    </>
  );
}
