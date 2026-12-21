import type { Metadata } from 'next';
import { getLocale, getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { afterReport, type DeliveryReport } from '@/domain/messages';
import { formatSaudiMobile } from '@/domain/phone';
import { formatDateTime } from '@/i18n/format';
import { ltr } from '@/i18n/text';
import { devOutbox, devOutboxOpen, devOutboxStatuses } from '@/server/sms';
import { reportDevMessageAction } from './actions';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('dev'))('outboxTitle'), robots: { index: false, follow: false } };
}

const REPORTS: DeliveryReport[] = ['delivered', 'failed'];

/**
 * The text messages and emails the development adapters kept instead of sending. Open only with
 * one of those adapters, and on a production build only with ?key=DEV_OUTBOX_KEY. A shop's message
 * can be reported delivered or not here, as a provider would report it.
 */
export default async function DevOutboxPage({ searchParams }: { searchParams: Promise<{ key?: string }> }) {
  const { key } = await searchParams;
  if (!devOutboxOpen(key)) notFound();
  const [t, tm, locale, messages] = await Promise.all([getTranslations('dev'), getTranslations('customerMessages'), getLocale(), devOutbox()]);
  const statuses = await devOutboxStatuses(messages.map((m) => m.id));
  return (
    <main id="main" className="mx-auto flex w-full max-w-[960px] flex-col gap-4 p-5 max-wide:p-4">
      <div className="k-title">
        <h1 className="m-0 text-[28px] leading-tight font-semibold">{t('outboxTitle')}</h1>
        <p className="m-0 mt-0.5 text-muted">{t('outboxLead')}</p>
      </div>
      {messages.length === 0 ? (
        <p className="m-0 rounded-card border border-line bg-surface p-4 text-muted">{t('empty')}</p>
      ) : (
        <ol className="m-0 flex list-none flex-col gap-3 p-0">
          {messages.map((m) => {
            const status = statuses.get(m.id);
            const reports = status ? REPORTS.filter((r) => afterReport(status, r)) : [];
            return (
              <li key={m.id} className="flex flex-col gap-2 rounded-card border border-line bg-surface p-4">
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[12.5px] text-muted">
                  <span>
                    {t('to')}: <b className="text-ink">{ltr(m.channel === 'email' ? m.to : formatSaudiMobile(m.to))}</b>
                  </span>
                  <span>
                    {t('channel')}: {t(`channels.${m.channel === 'whatsapp' || m.channel === 'email' ? m.channel : 'sms'}`)}
                  </span>
                  <span>
                    {t('sentAt')}: {formatDateTime(m.createdAt, locale)}
                  </span>
                  {status ? (
                    <span data-testid="outbox-status">
                      {t('shopMessage')}: {tm(`status.${status}`)}
                    </span>
                  ) : null}
                </div>
                {m.subject ? (
                  <p className="m-0 font-semibold" dir="auto" data-testid="outbox-subject">
                    {t('subject')}: {m.subject}
                  </p>
                ) : null}
                <p className="m-0 break-words whitespace-pre-wrap" dir="auto" data-testid="outbox-body">
                  {m.body}
                </p>
                {reports.length ? (
                  <form action={reportDevMessageAction} className="flex flex-wrap items-center gap-2">
                    <input type="hidden" name="id" value={m.id} />
                    {key ? <input type="hidden" name="key" value={key} /> : null}
                    <span className="text-[12.5px] text-muted">{t('reportLead')}</span>
                    {reports.map((r) => (
                      <button
                        key={r}
                        type="submit"
                        name="report"
                        value={r}
                        className="min-h-9 rounded-full border border-line bg-surface-2 px-3 text-[13px] font-semibold hover:border-ink max-wide:min-h-11"
                      >
                        {t(`report.${r}`)}
                      </button>
                    ))}
                  </form>
                ) : null}
              </li>
            );
          })}
        </ol>
      )}
    </main>
  );
}
