import type { Metadata } from 'next';
import { getLocale, getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { Pager, SearchBox } from '@/components/admin/parts';
import { contactOf } from '@/components/admin/text';
import { countText } from '@/components/leads/text';
import { Card } from '@/components/ui/Card';
import { Chip } from '@/components/ui/Chip';
import { PageHeader } from '@/components/ui/PageHeader';
import { SegLinks } from '@/components/ui/SegLinks';
import { ACCOUNT_FILTERS, accountFilterOf, pageOf, type AccountFilter } from '@/domain/admin';
import { formatSaudiMobile } from '@/domain/phone';
import { formatDate } from '@/i18n/format';
import { localName, ltr } from '@/i18n/text';
import { listAccounts } from '@/server/admin/accounts';
import { requireAdmin } from '@/server/admins';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('admin.accounts'))('title') };
}

type Param = string | string[] | undefined;
const one = (value: Param) => (Array.isArray(value) ? value[0] : value);

function accountsHref(filter: AccountFilter, q: string, page = 1): string {
  const params = new URLSearchParams();
  if (filter !== 'all') params.set('filter', filter);
  if (q) params.set('q', q);
  if (page > 1) params.set('page', String(page));
  const query = params.toString();
  return query ? `/admin/accounts?${query}` : '/admin/accounts';
}

/**
 * Everyone who can sign in to Khayt (decision 282), newest first: a filter, a search on the name,
 * address, number and shops, and each account's shops and state, each opening on its page.
 */
export default async function AdminAccountsPage({ searchParams }: { searchParams: Promise<{ filter?: Param; q?: Param; page?: Param }> }) {
  await requireAdmin();
  const search = await searchParams;
  const filter = accountFilterOf(one(search.filter));
  const q = (one(search.q) ?? '').trim().slice(0, 200);
  const page = pageOf(one(search.page));
  const [t, root, locale, list] = await Promise.all([getTranslations('admin'), getTranslations(), getLocale(), listAccounts({ filter, search: q, page })]);

  return (
    <>
      <PageHeader title={t('accounts.title')} subtitle={t('accounts.lead')} />
      <SearchBox action="/admin/accounts" label={t('accounts.searchLabel')} hint={t('accounts.searchHint')} value={q} filter={filter} />
      <SegLinks
        label={t('accounts.filters.label')}
        items={ACCOUNT_FILTERS.map((f) => ({
          key: f,
          href: accountsHref(f, q),
          current: f === filter,
          label: (
            <>
              {t(`accounts.filters.${f}`)}
              <span className="text-[12px] font-normal [font-variant-numeric:tabular-nums]">{countText(list.counts[f])}</span>
            </>
          ),
        }))}
      />
      <Card title={t('accounts.list.count', { count: list.total })} titleId="admin-accounts">
        {list.rows.length === 0 ? (
          <p className="m-0 text-muted">{t('accounts.list.empty')}</p>
        ) : (
          <div role="region" aria-label={t('accounts.list.label')} tabIndex={0} className="-mx-4 -mb-4 overflow-x-auto border-t border-line">
            <table className="k-table">
              <thead>
                <tr>
                  <th scope="col">{t('accounts.list.account')}</th>
                  <th scope="col">{t('accounts.list.shops')}</th>
                  <th scope="col">{t('accounts.list.made')}</th>
                  <th scope="col">{t('accounts.list.lastSignIn')}</th>
                  <th scope="col">{t('accounts.list.state')}</th>
                </tr>
              </thead>
              <tbody>
                {list.rows.map((a) => {
                  const contact = contactOf(a);
                  // Beside the address: an account without one is already named by its number.
                  const number = a.email ? (a.shopMobile ?? a.mobile) : null;
                  const shops = a.places.filter((p) => p.active);
                  return (
                    <tr key={a.id}>
                      <th scope="row" className="min-w-[200px]">
                        <Link href={`/admin/accounts/${a.id}`} prefetch={false} className="font-bold text-info underline underline-offset-[3px]">
                          {a.name ? <bdi>{a.name}</bdi> : <span className="[font-variant-numeric:tabular-nums]">{contact || '—'}</span>}
                        </Link>
                        {a.name && contact ? <span className="block text-[12px] font-normal whitespace-nowrap text-muted [font-variant-numeric:tabular-nums]">{contact}</span> : null}
                        {number ? (
                          <span className="block text-[12px] font-normal whitespace-nowrap text-muted [font-variant-numeric:tabular-nums]">{ltr(formatSaudiMobile(number))}</span>
                        ) : null}
                      </th>
                      <td className="max-w-[280px]">
                        {shops.length ? (
                          <span className="flex flex-col">
                            {shops.map((p) => (
                              <span key={p.shopId} className="flex flex-wrap items-center gap-1.5">
                                <bdi>{localName(locale, p.nameAr, p.nameEn)}</bdi>
                                <span className="text-[12px] text-muted">{root(`roles.${p.role}`)}</span>
                                {p.isDemo ? <Chip>{root('shell.demoShop')}</Chip> : null}
                              </span>
                            ))}
                          </span>
                        ) : (
                          <span className="text-muted">{t('accounts.list.noShop')}</span>
                        )}
                      </td>
                      <td className="whitespace-nowrap">{formatDate(a.createdAt, locale)}</td>
                      <td className="whitespace-nowrap">{a.lastSignInAt ? formatDate(a.lastSignInAt, locale) : <span className="text-muted">{t('common.never')}</span>}</td>
                      <td>
                        <span className="flex flex-wrap gap-1.5">
                          {a.admin ? <Chip tone="dark">{t('accounts.chips.admin')}</Chip> : null}
                          {a.disabledAt ? <Chip tone="bad">{t('accounts.chips.off')}</Chip> : null}
                          {a.email && !a.emailVerifiedAt ? <Chip tone="late">{t('accounts.chips.unconfirmed')}</Chip> : null}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      <Pager page={page} newer={page > 1 ? accountsHref(filter, q, page - 1) : null} older={list.more ? accountsHref(filter, q, page + 1) : null} />
    </>
  );
}
