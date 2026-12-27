import type { Metadata } from 'next';
import { getLocale, getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { EventList, Pager } from '@/components/admin/parts';
import { personLabel } from '@/components/admin/text';
import { Card } from '@/components/ui/Card';
import { PageHeader } from '@/components/ui/PageHeader';
import { pageOf } from '@/domain/admin';
import { isolate, localName } from '@/i18n/text';
import { adminEvents } from '@/server/admin/activity';
import { requireAdmin } from '@/server/admins';
import { isUuid } from '@/server/ids';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('admin.activity'))('title') };
}

type Param = string | string[] | undefined;
const one = (value: Param) => (Array.isArray(value) ? value[0] : value);

/**
 * Khayt's own record (decision 285): what its team did in the console, newest first, for good.
 * `?shop=…` or `?account=…` keeps what was done to one shop or one account (from their pages).
 */
export default async function AdminActivityPage({ searchParams }: { searchParams: Promise<{ shop?: Param; account?: Param; page?: Param }> }) {
  await requireAdmin();
  const search = await searchParams;
  const shopParam = one(search.shop);
  const accountParam = one(search.account);
  const shopId = isUuid(shopParam) ? shopParam : null;
  const userId = !shopId && isUuid(accountParam) ? accountParam : null;
  const page = pageOf(one(search.page));
  const [t, locale, events] = await Promise.all([getTranslations('admin.activity'), getLocale(), adminEvents({ shopId, userId, page })]);

  const first = events.rows[0];
  const name = shopId && first?.shop ? localName(locale, first.shop.nameAr, first.shop.nameEn) : userId && first?.account ? personLabel(first.account) : null;
  const href = (to: number) => {
    const params = new URLSearchParams();
    if (shopId) params.set('shop', shopId);
    if (userId) params.set('account', userId);
    if (to > 1) params.set('page', String(to));
    const query = params.toString();
    return query ? `/admin/activity?${query}` : '/admin/activity';
  };

  return (
    <>
      <PageHeader title={t('title')} subtitle={t('lead')} />
      {shopId || userId ? (
        <p className="m-0 flex flex-wrap items-center gap-x-3 gap-y-1">
          <span>{name ? t('only', { name: isolate(name) }) : t('onlyGone')}</span>
          <Link href="/admin/activity" prefetch={false} className="font-semibold text-info underline underline-offset-[3px]">
            {t('showAll')}
          </Link>
        </p>
      ) : null}
      <Card title={t('label')} titleId="admin-activity">
        <EventList rows={events.rows} label={t('label')} />
      </Card>
      <Pager page={page} newer={page > 1 ? href(page - 1) : null} older={events.more ? href(page + 1) : null} />
    </>
  );
}
