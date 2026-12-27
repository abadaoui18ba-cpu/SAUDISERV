import type { Metadata } from 'next';
import { getLocale, getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { ActionForm, FormMessage } from '@/components/forms/ActionForm';
import { SubmitButton } from '@/components/forms/fields';
import { Bubble } from '@/components/messages/Bubble';
import { ToSendList } from '@/components/messages/ToSend';
import { CampaignChip } from '@/components/modules/reach/CampaignsTab';
import { BackLink } from '@/components/ui/BackLink';
import { Card } from '@/components/ui/Card';
import { Kpi, KpiList } from '@/components/ui/Kpi';
import { Note } from '@/components/ui/Note';
import { PageHeader } from '@/components/ui/PageHeader';
import { runsReach } from '@/domain/modules/reach/access';
import { fillName } from '@/domain/modules/reach/texts';
import { formatDate, formatDateTime, formatMoney } from '@/i18n/format';
import { isolate } from '@/i18n/text';
import { campaignView } from '@/server/modules/reach/campaigns';
import { requireModule } from '@/server/viewer';
import { stopCampaignAction } from '../../actions';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('reach'))('campaign.one') };
}

/** One campaign: what waits to be sent by hand, what was sent, and the orders that came after. The front desk sends; what it brought is the owner's. */
export default async function CampaignPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ done?: string | string[] }> }) {
  const viewer = await requireModule('reach');
  const [{ id }, search, locale, t] = await Promise.all([params, searchParams, getLocale(), getTranslations('reach')]);
  const [view, ar, en] = await Promise.all([campaignView(viewer, id), getTranslations({ locale: 'ar', namespace: 'reach.campaign' }), getTranslations({ locale: 'en', namespace: 'reach.campaign' })]);
  if (!view) notFound();
  const { row, byHand, toSend, today, opensAt } = view, owner = runsReach(viewer.role), done = search.done === 'written' || search.done === 'stopped' ? search.done : null, full = today.sent >= today.most;
  return (
    <>
      <BackLink href="/marketing?tab=campaigns" label={t('tabs.campaigns')} />
      <PageHeader title={isolate(row.name)} subtitle={`${t(`groups.names.${row.group}`)} · ${formatDate(row.createdAt, locale)}`} actions={<CampaignChip row={row} byHand={byHand} t={t} />} />
      {done ? <Note tone="good" icon="check"><span role="status">{t(done === 'stopped' ? 'done.stopped' : byHand ? 'done.madeByHand' : 'done.written')}</span></Note> : null}
      {byHand && row.waiting ? (
        <Card title={t('send.title')} titleId="to-send" className="border-tape">
          <p className="m-0 max-w-[80ch] text-muted">{t('send.how')}</p>
          <p className="m-0 font-semibold">{t('send.today', { sent: today.sent, most: today.most })}</p>
          {opensAt ? <Note tone="info">{t('send.closed', { time: formatDateTime(opensAt, locale) })}</Note> : full ? <Note tone="info">{t('send.full')}</Note> : null}
          {toSend.length ? <ToSendList messages={toSend} labelledBy="to-send" /> : null}
        </Card>
      ) : null}
      <KpiList label={t('campaign.one')} wide>
        <Kpi label={t('campaigns.sent')} value={t('campaigns.of', { sent: row.sent, people: row.people })} sub={row.failed ? t('campaigns.failed', { count: row.failed }) : t('campaigns.stopped', { count: row.stopped })} />
        {row.brought ? (
          <>
            <Kpi label={t('campaigns.orders')} value={String(row.brought.orders)} sub={t('pieces', { count: row.brought.pieces })} tone={row.brought.orders ? 'good' : undefined} />
            <Kpi label={t('campaigns.sales')} value={formatMoney(row.brought.amount, locale)} sub={t('campaigns.estimate')} />
          </>
        ) : null}
      </KpiList>
      {row.brought ? <p className="m-0 max-w-[80ch] text-[12.5px] text-muted">{t('campaigns.what')}</p> : null}
      <Card title={t('campaign.words')} titleId="words">
        <div className="flex flex-wrap gap-4">
          <Bubble lang="ar" body={fillName(view.bodyAr, ar('someone'))} />
          {view.bodyEn ? <Bubble lang="en" body={fillName(view.bodyEn, en('someone'))} /> : null}
        </div>
        {owner && row.waiting ? (
          <ActionForm action={stopCampaignAction.bind(null, id)} className="flex flex-col gap-3">
            <p className="m-0 text-muted">{t('campaign.stopWhat', { count: row.waiting })}</p>
            <SubmitButton variant="danger" className="self-start">{t('campaign.stopIt')}</SubmitButton>
            <FormMessage />
          </ActionForm>
        ) : null}
      </Card>
    </>
  );
}
