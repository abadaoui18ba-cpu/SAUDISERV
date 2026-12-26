import Link from 'next/link';
import { ButtonLink } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Chip } from '@/components/ui/Chip';
import { Kpi, KpiList } from '@/components/ui/Kpi';
import { Rows } from '@/components/ui/Rows';
import { formatDate, formatMoney } from '@/i18n/format';
import type { CampaignsView } from '@/server/modules/reach/campaigns';
import { LINK, type ReachT, type TabProps } from './text';

/** Where a campaign stands, in a word. */
export function CampaignChip({ row, byHand, t }: { row: CampaignsView['rows'][number]; byHand: boolean; t: ReachT }) {
  if (row.waiting) return <Chip tone="late">{t(byHand ? 'campaigns.toSend' : 'campaigns.going', { count: row.waiting })}</Chip>;
  return row.counting ? <Chip tone="info">{t('campaigns.counting')}</Chip> : <Chip tone="idle">{t('campaigns.over')}</Chip>;
}

/** What was written to the customers, and the orders that came after (decision 474). The front desk sees those with messages to send. */
export function CampaignsTab({ view, owner, locale, t }: TabProps & { view: CampaignsView; owner: boolean }) {
  const { rows, byHand } = view;
  if (!rows.length) {
    return (
      <Card title={t(owner ? 'campaigns.emptyTitle' : 'campaigns.noneTitle')}>
        <p className="m-0 max-w-[70ch] text-muted">{t(owner ? 'campaigns.empty' : 'campaigns.none')}</p>
        {owner ? <ButtonLink href="/marketing?tab=groups" className="self-start">{t('campaigns.choose')}</ButtonLink> : null}
      </Card>
    );
  }
  const sum = (of: (r: (typeof rows)[number]) => number) => rows.reduce((s, r) => s + of(r), 0);
  return (
    <>
      {owner ? (
        <KpiList label={t('tabs.campaigns')} wide>
          <Kpi label={t('campaigns.sent')} value={String(sum((r) => r.sent))} sub={t('campaigns.stopped', { count: sum((r) => r.stopped) })} />
          <Kpi label={t('campaigns.orders')} value={String(sum((r) => r.brought?.orders ?? 0))} sub={t('campaigns.within')} tone={sum((r) => r.brought?.orders ?? 0) ? 'good' : undefined} />
          <Kpi label={t('campaigns.sales')} value={formatMoney(sum((r) => r.brought?.amount ?? 0), locale)} sub={t('campaigns.estimate')} />
        </KpiList>
      ) : null}
      <Rows
        label={t('tabs.campaigns')}
        columns={[
          { key: 'name', head: t('campaigns.campaign') }, { key: 'sent', head: t('campaigns.sent'), n: true },
          ...(owner ? [{ key: 'orders', head: t('campaigns.orders'), n: true }, { key: 'sales', head: t('campaigns.sales'), n: true }] : []),
          { key: 'state', head: t('campaigns.state') },
        ]}
        rows={rows.map((r) => ({
          key: r.id,
          name: (
            <span className="flex min-w-0 flex-col gap-0.5">
              <Link href={`/marketing/campaigns/${r.id}`} prefetch={false} className={`${LINK} font-semibold`}><bdi>{r.name}</bdi></Link>
              <small className="text-[12.5px] font-normal text-muted">{t(`groups.names.${r.group}`)} · {formatDate(r.createdAt, locale)}</small>
            </span>
          ),
          cells: [t('campaigns.of', { sent: r.sent, people: r.people }), ...(r.brought ? [String(r.brought.orders), <b key="sales">{formatMoney(r.brought.amount, locale)}</b>] : [])],
          chip: <CampaignChip row={r} byHand={byHand} t={t} />,
        }))}
      />
    </>
  );
}
