import type { Metadata } from 'next';
import { getLocale, getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { NeedsCard } from '@/components/admin/NeedsCard';
import { MobileLinks } from '@/components/admin/parts';
import { ServerCard } from '@/components/admin/ServerCard';
import { ShopTable } from '@/components/admin/ShopTable';
import { countText, percentOf } from '@/components/leads/text';
import { Card } from '@/components/ui/Card';
import { Kpi, KpiList } from '@/components/ui/Kpi';
import { PageHeader } from '@/components/ui/PageHeader';
import { lastUsed } from '@/domain/admin';
import { partsDown } from '@/domain/health';
import { formatDate } from '@/i18n/format';
import { localName, ltr } from '@/i18n/text';
import { missingNeeds } from '@/server/admin/needs';
import { adminOverview } from '@/server/admin/overview';
import type { AdminShop } from '@/server/admin/shops';
import { requireAdmin } from '@/server/admins';
import { env } from '@/server/env';
import { signsOfLife } from '@/server/health';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('admin.overview'))('title') };
}

/** One of the two lists of shops to call: each shop, who to call there and on which number, and since when. */
async function CallList({ title, hint, shops, when, all }: { title: string; hint: string; shops: AdminShop[]; when: 'made' | 'lastUsed'; all: string }) {
  const [t, locale] = await Promise.all([getTranslations('admin.overview.help'), getLocale()]);
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <div>
        <h3 className="m-0 text-[14px] font-bold">{title}</h3>
        <p className="m-0 text-[12.5px] text-muted">{hint}</p>
      </div>
      {shops.length === 0 ? (
        <p className="m-0 text-muted">{t('none')}</p>
      ) : (
        <ul className="m-0 flex list-none flex-col p-0">
          {shops.map((s) => {
            const used = lastUsed(s);
            return (
              <li key={s.id} className="flex flex-col border-b border-line py-2 last:border-b-0">
                <Link href={`/admin/shops/${s.id}`} prefetch={false} className="self-start font-semibold text-info underline underline-offset-[3px]">
                  <bdi>{localName(locale, s.nameAr, s.nameEn)}</bdi>
                </Link>
                {s.ownerName ? (
                  <span className="text-[12.5px] text-muted">
                    <bdi>{s.ownerName}</bdi>
                  </span>
                ) : null}
                {s.ownerMobile ? <MobileLinks mobile={s.ownerMobile} className="text-[13px] font-semibold" /> : null}
                {s.ownerEmail ? <span className="text-[12.5px] text-muted [overflow-wrap:anywhere]">{ltr(s.ownerEmail)}</span> : null}
                <span className="text-[12.5px] text-muted">
                  {when === 'made' || !used ? t('made', { date: formatDate(s.createdAt, locale) }) : t('lastUsed', { date: formatDate(used, locale) })}
                </span>
              </li>
            );
          })}
        </ul>
      )}
      <Link href={all} prefetch={false} className="self-start text-[13px] font-semibold text-info underline underline-offset-[3px]">
        {t('all')}
      </Link>
    </div>
  );
}

/**
 * The console's first page (decision 280): what Khayt still needs before shops can pay (decision
 * 366), its shops, their subscriptions and accounts in figures, how far the shops made in the last
 * 30 days got, the shops to call, the newest shops, and the server's own parts (371): those come
 * first when one has stopped. Khayt's demo shop is left out of the figures.
 */
export default async function AdminOverviewPage() {
  await requireAdmin();
  const now = new Date();
  const [t, o, signs] = await Promise.all([getTranslations('admin'), adminOverview(now), signsOfLife()]);
  const needs = await missingNeeds(signs.beats, now);
  const down = partsDown(signs, now);
  const funnel = (['made', 'customer', 'order', 'invoice'] as const).map((step) => {
    const count = { made: o.activation.shops, customer: o.activation.customers, order: o.activation.orders, invoice: o.activation.invoices }[step];
    return { step, count, percent: percentOf(count, o.activation.shops) };
  });

  return (
    <>
      <PageHeader title={t('overview.title')} subtitle={t('overview.lead')} />
      {down.length ? <ServerCard signs={signs} down={down} /> : null}
      <NeedsCard needs={needs} healthUrl={`${env().APP_URL}/api/health/all`} />

      <KpiList label={t('overview.kpis.label')}>
        <Kpi label={t('overview.kpis.shops')} value={countText(o.shops)} sub={t('overview.kpis.shopsSub', { count: countText(o.newShops) })} href="/admin/shops" />
        <Kpi
          label={t('overview.kpis.active')}
          value={countText(o.activeShops)}
          sub={t('overview.kpis.activeSub', { percent: percentOf(o.activeShops, o.shops) })}
          tone={o.activeShops ? 'good' : undefined}
          href="/admin/shops?filter=active"
        />
        <Kpi
          label={t('overview.kpis.quiet')}
          value={countText(o.quietShops)}
          sub={t('overview.kpis.quietSub')}
          tone={o.quietShops ? 'late' : undefined}
          href="/admin/shops?filter=quiet"
        />
        <Kpi label={t('overview.kpis.paused')} value={countText(o.pausedShops)} tone={o.pausedShops ? 'bad' : undefined} href="/admin/shops?filter=paused" />
        <Kpi label={t('overview.kpis.orders')} value={countText(o.orders30)} sub={t('overview.kpis.ordersSub')} />
        <Kpi label={t('overview.kpis.messages')} value={countText(o.messages30)} sub={t('overview.kpis.messagesSub')} />
      </KpiList>
      <KpiList label={t('overview.kpis.plansLabel')}>
        <Kpi
          label={t('overview.kpis.trial')}
          value={countText(o.trialShops)}
          sub={t('overview.kpis.trialSub', { count: countText(o.trialEnding) })}
          tone={o.trialEnding ? 'late' : undefined}
          href="/admin/shops?filter=trial"
        />
        <Kpi
          label={t('overview.kpis.subscribed')}
          value={countText(o.subscribedShops)}
          sub={t('overview.kpis.subscribedSub', { count: countText(o.renewing) })}
          tone={o.subscribedShops ? 'good' : undefined}
          href="/admin/shops?filter=subscribed"
        />
        <Kpi
          label={t('overview.kpis.locked')}
          value={countText(o.lockedShops)}
          sub={t('overview.kpis.lockedSub')}
          tone={o.lockedShops ? 'bad' : undefined}
          href="/admin/shops?filter=locked"
        />
      </KpiList>
      <KpiList label={t('overview.kpis.accountsLabel')}>
        <Kpi label={t('overview.kpis.accounts')} value={countText(o.accounts)} sub={t('overview.kpis.accountsSub', { count: countText(o.newAccounts) })} href="/admin/accounts" />
        <Kpi
          label={t('overview.kpis.toConfirm')}
          value={countText(o.toConfirm)}
          tone={o.toConfirm ? 'late' : undefined}
          href="/admin/accounts?filter=unconfirmed"
        />
        <Kpi label={t('overview.kpis.off')} value={countText(o.accountsOff)} href="/admin/accounts?filter=off" />
      </KpiList>

      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,460px),1fr))] items-start gap-4">
        <Card title={t('overview.funnel.title')} titleId="admin-funnel">
          {o.activation.shops === 0 ? (
            <p className="m-0 text-muted">{t('overview.funnel.empty')}</p>
          ) : (
            // One measure, so one colour; each step says its count and share in words, so the bars only show it.
            <ol aria-label={t('overview.funnel.label')} className="m-0 flex list-none flex-col gap-3 p-0">
              {funnel.map((f) => (
                <li key={f.step} className="flex flex-col gap-1">
                  <span className="flex flex-wrap items-baseline justify-between gap-x-3">
                    <span>{t(`overview.funnel.${f.step}`)}</span>
                    <span className="font-semibold [font-variant-numeric:tabular-nums]">{t('overview.funnel.value', { count: countText(f.count), percent: f.percent })}</span>
                  </span>
                  <span aria-hidden="true" className="block h-2 overflow-hidden rounded-[4px] bg-idle-bg">
                    <span className="block h-full rounded-e-[4px] bg-brand" style={{ width: `${f.percent}%`, minWidth: f.count ? 4 : 0 }} />
                  </span>
                </li>
              ))}
            </ol>
          )}
        </Card>

        <Card title={t('overview.help.title')} titleId="admin-help">
          <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,200px),1fr))] gap-4">
            <CallList title={t('overview.help.new')} hint={t('overview.help.newHint')} shops={o.toHelp} when="made" all="/admin/shops?filter=starting" />
            <CallList title={t('overview.help.quiet')} hint={t('overview.help.quietHint')} shops={o.quiet} when="lastUsed" all="/admin/shops?filter=quiet" />
          </div>
        </Card>
      </div>

      <Card title={t('overview.newest.title')} titleId="admin-newest" actions={
        <Link href="/admin/shops" prefetch={false} className="text-[13px] font-semibold text-info underline underline-offset-[3px]">
          {t('overview.help.all')}
        </Link>
      }>
        {o.newest.length === 0 ? <p className="m-0 text-muted">{t('overview.newest.empty')}</p> : <ShopTable rows={o.newest} label={t('overview.newest.title')} now={now} />}
      </Card>
      {down.length ? null : <ServerCard signs={signs} down={down} />}
    </>
  );
}
