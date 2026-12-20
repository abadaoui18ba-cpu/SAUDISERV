import type { Metadata } from 'next';
import { getLocale, getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { countText, deviceLabel, pageLabel, percentOf, sourceLabel } from '@/components/leads/text';
import { buttonClass } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Chip } from '@/components/ui/Chip';
import { Kpi, KpiList } from '@/components/ui/Kpi';
import { PageHeader } from '@/components/ui/PageHeader';
import { SegLinks } from '@/components/ui/SegLinks';
import { formatSaudiMobile } from '@/domain/phone';
import { clockTime, LEAD_FILTERS, LEAD_PERIODS, leadFilterOf, leadPeriodOf, type LeadFilter, type LeadPeriod } from '@/domain/tracking';
import { formatDateTime } from '@/i18n/format';
import { localName, ltr } from '@/i18n/text';
import { requireAdmin } from '@/server/admins';
import { leadList, leadSources, leadSummary, pageStats, periodStart } from '@/server/leads';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('leads'))('title') };
}

type Param = string | string[] | undefined;
const one = (value: Param) => (Array.isArray(value) ? value[0] : value);

/** The list's address for a period, a kind of browser and a page of the list. */
function leadsHref(days: LeadPeriod, who: LeadFilter, page = 1): string {
  const params = new URLSearchParams();
  params.set('days', String(days));
  if (who !== 'all') params.set('who', who);
  if (page > 1) params.set('page', String(page));
  return `/admin/leads?${params.toString()}`;
}

/**
 * Visits and leads (Khayt's admins only): the period in figures, where new visitors came from,
 * the pages opened most, and every browser that opened a page, the latest first, each opening on
 * its visits. The figures count browsers: one person on a phone and a computer is two.
 */
export default async function LeadsPage({ searchParams }: { searchParams: Promise<{ days?: Param; who?: Param; page?: Param }> }) {
  await requireAdmin();
  const search = await searchParams;
  const days = leadPeriodOf(one(search.days));
  const who = leadFilterOf(one(search.who));
  const pageNo = Math.min(10_000, Math.max(1, Math.trunc(Number(one(search.page))) || 1));
  const since = periodStart(days);
  const [t, root, locale, summary, sources, pages, list] = await Promise.all([
    getTranslations('leads'),
    getTranslations(),
    getLocale(),
    leadSummary(since),
    leadSources(since),
    pageStats(since),
    leadList(since, who, pageNo),
  ]);
  const num = 'n';

  return (
    <>
      <PageHeader
        title={t('title')}
        subtitle={t('lead')}
        actions={
          // A plain link: a prefetch would make the file.
          <a href={`/admin/leads/export?days=${days}`} className={buttonClass('secondary')}>
            {t('export.link')}
          </a>
        }
      />
      <SegLinks label={t('period')} items={LEAD_PERIODS.map((d) => ({ key: String(d), href: leadsHref(d, who), label: t('days', { days: d }), current: d === days }))} />

      <KpiList label={t('kpis.label')}>
        <Kpi label={t('kpis.visitors')} value={countText(summary.visitors)} sub={t('kpis.visitorsSub')} />
        <Kpi label={t('kpis.newVisitors')} value={countText(summary.newVisitors)} sub={t('kpis.newVisitorsSub')} />
        <Kpi label={t('kpis.signedUp')} value={countText(summary.signedUp)} sub={t('kpis.ofNew', { percent: percentOf(summary.signedUp, summary.newVisitors) })} />
        <Kpi label={t('kpis.madeShop')} value={countText(summary.madeShop)} sub={t('kpis.ofNew', { percent: percentOf(summary.madeShop, summary.newVisitors) })} />
        <Kpi
          label={t('kpis.landing')}
          value={summary.landingMedian === null ? '—' : <span className="[font-variant-numeric:tabular-nums]">{clockTime(summary.landingMedian)}</span>}
          sub={summary.landingViews ? t('kpis.landingSub', { views: summary.landingViews }) : t('kpis.noLanding')}
        />
      </KpiList>

      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,460px),1fr))] items-start gap-4">
        <Card title={t('sources.title')} titleId="lead-sources">
          {sources.length === 0 ? (
            <p className="m-0 text-muted">{t('sources.empty')}</p>
          ) : (
            <div role="region" aria-label={t('sources.label')} tabIndex={0} className="-mx-4 -mb-4 overflow-x-auto border-t border-line">
              <table className="k-table min-w-0">
                <thead>
                  <tr>
                    <th scope="col">{t('sources.source')}</th>
                    <th scope="col">{t('sources.campaign')}</th>
                    <th scope="col" className={num}>
                      {t('sources.visitors')}
                    </th>
                    <th scope="col" className={num}>
                      {t('sources.signedUp')}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {sources.map((s) => (
                    <tr key={`${s.source ?? ''}/${s.campaign ?? ''}`}>
                      <th scope="row">
                        <bdi>{sourceLabel(s.source, t)}</bdi>
                        {s.source === null ? <span className="block text-[12px] font-normal text-muted">{t('sources.directHint')}</span> : null}
                      </th>
                      <td className="whitespace-nowrap">{s.campaign ? <bdi>{s.campaign}</bdi> : '—'}</td>
                      <td className={num}>{countText(s.visitors)}</td>
                      <td className={num}>{countText(s.signedUp)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        <Card title={t('pages.title')} titleId="lead-pages">
          {pages.length === 0 ? (
            <p className="m-0 text-muted">{t('pages.empty')}</p>
          ) : (
            <div role="region" aria-label={t('pages.label')} tabIndex={0} className="-mx-4 -mb-4 overflow-x-auto border-t border-line">
              <table className="k-table min-w-0">
                <thead>
                  <tr>
                    <th scope="col">{t('pages.page')}</th>
                    <th scope="col" className={num}>
                      {t('pages.views')}
                    </th>
                    <th scope="col" className={num}>
                      {t('pages.visitors')}
                    </th>
                    <th scope="col" className={num}>
                      {t('pages.median')}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {pages.map((p) => (
                    <tr key={p.page}>
                      <th scope="row">
                        <bdi>{pageLabel(p.page, t)}</bdi>
                      </th>
                      <td className={num}>{countText(p.views)}</td>
                      <td className={num}>{countText(p.visitors)}</td>
                      <td className={num}>{p.medianSeconds === null ? '—' : clockTime(p.medianSeconds)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </div>

      <Card
        title={t('list.title')}
        titleId="lead-list"
        actions={<SegLinks label={t('who.label')} items={LEAD_FILTERS.map((f) => ({ key: f, href: leadsHref(days, f), label: t(`who.${f}`), current: f === who }))} />}
      >
        {list.rows.length === 0 ? (
          <p className="m-0 text-muted">{t('list.empty')}</p>
        ) : (
          <div role="region" aria-label={t('list.label')} tabIndex={0} className="-mx-4 overflow-x-auto border-y border-line">
            <table className="k-table">
              <thead>
                <tr>
                  <th scope="col">{t('list.lastSeen')}</th>
                  <th scope="col">{t('list.firstSeen')}</th>
                  <th scope="col">{t('list.cameFrom')}</th>
                  <th scope="col">{t('list.firstPage')}</th>
                  <th scope="col" className={num}>
                    {t('list.pages')}
                  </th>
                  <th scope="col" className={num}>
                    {t('list.visits')}
                  </th>
                  <th scope="col" className={num}>
                    {t('list.time')}
                  </th>
                  <th scope="col">{t('list.account')}</th>
                </tr>
              </thead>
              <tbody>
                {list.rows.map((row) => (
                  <tr key={row.id}>
                    <th scope="row" className="whitespace-nowrap">
                      <Link href={`/admin/leads/${row.id}`} prefetch={false} className="font-bold text-info underline underline-offset-[3px]">
                        {formatDateTime(row.lastSeenAt, locale)}
                      </Link>
                      <span className="block text-[12px] font-normal text-muted">{deviceLabel(row.device, t)}</span>
                    </th>
                    <td className="whitespace-nowrap">{formatDateTime(row.firstSeenAt, locale)}</td>
                    <td className="max-w-[220px]">
                      <bdi>{sourceLabel(row.utmSource ?? row.referrer, t)}</bdi>
                      {row.utmCampaign ? (
                        <span className="block text-[12px] whitespace-nowrap text-muted">
                          <bdi>{row.utmCampaign}</bdi>
                        </span>
                      ) : null}
                    </td>
                    <td>
                      <bdi>{pageLabel(row.landingPage, t)}</bdi>
                    </td>
                    <td className={num}>{countText(row.pages)}</td>
                    <td className={num}>{countText(row.visits)}</td>
                    <td className={num}>{clockTime(row.seconds)}</td>
                    <td className="max-w-[260px]">
                      {row.account ? (
                        <span className="flex flex-col">
                          <span className="whitespace-nowrap [font-variant-numeric:tabular-nums]">{ltr(formatSaudiMobile(row.account.mobile))}</span>
                          {row.shops.map((shop) => (
                            <span key={shop.shopId} className="flex flex-wrap items-center gap-1.5 text-[12px] text-muted">
                              <bdi>{localName(locale, shop.nameAr, shop.nameEn)}</bdi>
                              {shop.isDemo ? <Chip>{root('shell.demoShop')}</Chip> : null}
                            </span>
                          ))}
                        </span>
                      ) : (
                        '—'
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {pageNo > 1 || list.more ? (
          <nav aria-label={t('list.page', { page: pageNo })} className="flex flex-wrap items-center gap-2">
            {pageNo > 1 ? (
              <Link href={leadsHref(days, who, pageNo - 1)} scroll={false} className={buttonClass('secondary', 'sm')}>
                {t('list.newer')}
              </Link>
            ) : null}
            {list.more ? (
              <Link href={leadsHref(days, who, pageNo + 1)} scroll={false} className={buttonClass('secondary', 'sm')}>
                {t('list.older')}
              </Link>
            ) : null}
            <span className="text-[12.5px] text-muted">{t('list.page', { page: pageNo })}</span>
          </nav>
        ) : null}
      </Card>
    </>
  );
}
