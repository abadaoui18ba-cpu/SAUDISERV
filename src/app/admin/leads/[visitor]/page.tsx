import type { Metadata } from 'next';
import { getLocale, getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { countText, deviceLabel, languageLabel, pageLabel, sourceLabel } from '@/components/leads/text';
import { BackLink } from '@/components/ui/BackLink';
import { Card, DefinitionList } from '@/components/ui/Card';
import { Chip } from '@/components/ui/Chip';
import { PageHeader } from '@/components/ui/PageHeader';
import { accountName } from '@/domain/accounts';
import { riyadhTime } from '@/domain/calendar';
import { clockTime, visitsOf } from '@/domain/tracking';
import { formatDate, formatDateTime, formatTime } from '@/i18n/format';
import { localName, ltr } from '@/i18n/text';
import { requireAdmin } from '@/server/admins';
import { isUuid } from '@/server/ids';
import { leadDetail } from '@/server/leads';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('leads'))('detail.title') };
}

/**
 * One browser (Khayt's admins only): when and how it first came, the account signed in on it and
 * that account's shops (each opens on its page, with its owner's number), and its visits, the
 * latest first, each with its pages in order and the time each stayed on screen.
 */
export default async function LeadPage({ params }: { params: Promise<{ visitor: string }> }) {
  await requireAdmin();
  const { visitor } = await params;
  if (!isUuid(visitor)) notFound();
  const lead = await leadDetail(visitor);
  if (!lead) notFound();
  const [t, root, locale] = await Promise.all([getTranslations('leads'), getTranslations(), getLocale()]);

  const campaign = (['medium', 'campaign', 'term', 'content'] as const).flatMap((tag) => {
    const value = lead.campaign[tag];
    return value ? [{ key: tag, term: t(`detail.${tag}`), value: <bdi>{value}</bdi> }] : [];
  });
  const otherAccounts = [...lead.accounts].filter(([id]) => id !== lead.account?.id);
  const visits = visitsOf(lead.views).reverse();
  const num = 'n';

  return (
    <>
      <BackLink href="/admin/leads" label={t('detail.back')} />
      <PageHeader title={t('detail.title')} subtitle={formatDateTime(lead.firstSeenAt, locale)} />
      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,420px),1fr))] items-start gap-4">
        <Card title={t('detail.facts')}>
          <DefinitionList
            items={[
              { key: 'first', term: t('detail.firstSeen'), value: formatDateTime(lead.firstSeenAt, locale) },
              { key: 'last', term: t('detail.lastSeen'), value: formatDateTime(lead.lastSeenAt, locale) },
              { key: 'from', term: t('detail.cameFrom'), value: <bdi>{sourceLabel(lead.campaign.source ?? lead.referrer, t)}</bdi> },
              ...(lead.campaign.source && lead.referrer ? [{ key: 'site', term: t('sources.source'), value: <bdi>{lead.referrer}</bdi> }] : []),
              ...campaign,
              { key: 'page', term: t('detail.firstPage'), value: <bdi>{pageLabel(lead.landingPage, t)}</bdi> },
              { key: 'device', term: t('detail.device'), value: deviceLabel(lead.device, t) },
              { key: 'total', term: t('detail.total'), value: t('detail.totalValue', { pages: lead.totalViews, time: clockTime(lead.totalSeconds) }) },
            ]}
          />
        </Card>

        <Card title={t('detail.account')}>
          {lead.account ? (
            <>
              <DefinitionList
                items={[
                  { key: 'mobile', term: t('detail.account'), value: ltr(accountName(lead.account)) },
                  { key: 'made', term: t('detail.accountMade'), value: formatDateTime(lead.account.createdAt, locale) },
                  ...(lead.linkedAt ? [{ key: 'linked', term: t('detail.linked'), value: formatDateTime(lead.linkedAt, locale) }] : []),
                ]}
              />
              <h3 className="m-0 text-[13px] font-bold text-muted">{t('detail.shops')}</h3>
              {lead.shops.length === 0 ? (
                <p className="m-0 text-muted">{t('detail.noShop')}</p>
              ) : (
                <ul className="m-0 flex list-none flex-col gap-2 p-0">
                  {lead.shops.map((shop) => (
                    <li key={shop.shopId} className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-[10px] border border-line px-3 py-2">
                      <Link href={`/admin/shops/${shop.shopId}`} prefetch={false} className="font-semibold text-info underline underline-offset-[3px]">
                        <bdi>{localName(locale, shop.nameAr, shop.nameEn)}</bdi>
                      </Link>
                      {shop.isDemo ? <Chip>{root('shell.demoShop')}</Chip> : null}
                      {shop.active ? null : <Chip tone="late">{t('detail.inactive')}</Chip>}
                      <span className="basis-full text-[12.5px] text-muted">
                        {t('detail.shopRole', { role: root(`roles.${shop.role}` as Parameters<typeof root>[0]), date: formatDate(shop.createdAt, locale) })}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </>
          ) : (
            <p className="m-0 text-muted">{t('detail.noAccount')}</p>
          )}
          {otherAccounts.length ? (
            <>
              <h3 className="m-0 text-[13px] font-bold text-muted">{t('detail.accounts')}</h3>
              <ul className="m-0 flex list-none flex-col gap-1 p-0">
                {otherAccounts.map(([id, account]) => (
                  <li key={id} className="[font-variant-numeric:tabular-nums]">
                    {ltr(accountName(account))}
                  </li>
                ))}
              </ul>
            </>
          ) : null}
          {lead.otherBrowsers.length ? (
            <>
              <h3 className="m-0 text-[13px] font-bold text-muted">{t('detail.otherBrowsers')}</h3>
              <ul className="m-0 flex list-none flex-col gap-1 p-0">
                {lead.otherBrowsers.map((b) => (
                  <li key={b.id}>
                    <Link href={`/admin/leads/${b.id}`} prefetch={false} className="text-info underline underline-offset-[3px]">
                      {formatDateTime(b.lastSeenAt, locale)}
                    </Link>
                    <span className="text-[12.5px] text-muted"> · {deviceLabel(b.device, t)}</span>
                  </li>
                ))}
              </ul>
            </>
          ) : null}
        </Card>
      </div>

      <Card title={t('detail.visits')} titleId="lead-visits">
        {lead.totalViews > lead.views.length ? <p className="m-0 text-[12.5px] text-muted">{t('detail.latest', { shown: countText(lead.views.length), total: countText(lead.totalViews) })}</p> : null}
        {visits.map((pages) => {
          const first = pages[0];
          if (!first) return null;
          const seconds = pages.reduce((sum, p) => sum + (p.seconds ?? 0), 0);
          const label = t('detail.visitLabel', { date: formatDateTime(first.startedAt, locale) });
          return (
            <section key={first.id} className="flex flex-col gap-2 border-t border-line pt-3 first-of-type:border-t-0 first-of-type:pt-0">
              <h3 className="m-0 flex flex-wrap items-baseline gap-x-2 text-[14px] font-bold">
                {formatDateTime(first.startedAt, locale)}
                <span className="text-[12.5px] font-normal text-muted">{t('detail.visitSummary', { pages: pages.length, time: clockTime(seconds) })}</span>
              </h3>
              <div role="region" aria-label={label} tabIndex={0} className="overflow-x-auto rounded-[10px] border border-line">
                <table className="k-table">
                  <thead>
                    <tr>
                      <th scope="col">{t('detail.columns.time')}</th>
                      <th scope="col">{t('detail.columns.page')}</th>
                      <th scope="col" className={num}>
                        {t('detail.columns.onScreen')}
                      </th>
                      <th scope="col" className={num}>
                        {t('detail.columns.scrolled')}
                      </th>
                      <th scope="col">{t('detail.columns.language')}</th>
                      <th scope="col">{t('detail.columns.shop')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {pages.map((view) => {
                      const shop = view.shopId ? lead.shopNames.get(view.shopId) : undefined;
                      return (
                        <tr key={view.id}>
                          <td className="whitespace-nowrap [font-variant-numeric:tabular-nums]">{formatTime(riyadhTime(view.startedAt), locale)}</td>
                          <th scope="row">
                            <bdi>{pageLabel(view.page, t)}</bdi>
                            {view.utmSource || view.referrer ? (
                              <span className="block text-[12px] font-normal text-muted">
                                {/* A name isn't broken at its hyphen (demo-week); the line breaks between the two. */}
                                <bdi className="whitespace-nowrap">{view.utmSource ?? view.referrer}</bdi>
                                {view.utmCampaign ? (
                                  <>
                                    {' · '}
                                    <bdi className="whitespace-nowrap">{view.utmCampaign}</bdi>
                                  </>
                                ) : null}
                              </span>
                            ) : null}
                          </th>
                          {/* None: the browser closed before it could say. */}
                          <td className={num}>{view.seconds === null ? '—' : clockTime(view.seconds)}</td>
                          <td className={num}>{view.scrolled === null ? '—' : `${view.scrolled}%`}</td>
                          <td>{languageLabel(view.language, t)}</td>
                          <td>{shop ? <bdi>{localName(locale, shop.nameAr, shop.nameEn)}</bdi> : '—'}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>
          );
        })}
      </Card>
    </>
  );
}
