import type { Metadata } from 'next';
import { getLocale, getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { formatSaudiMobile } from '@/domain/phone';
import { formatDateTime } from '@/i18n/format';
import { ltr } from '@/i18n/text';
import { devOutbox, devOutboxOpen } from '@/server/sms';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('dev'))('outboxTitle'), robots: { index: false, follow: false } };
}

/**
 * The text messages the development SMS adapter kept instead of sending. Open only with that
 * adapter, and on a production build only with ?key=DEV_OUTBOX_KEY.
 */
export default async function DevOutboxPage({ searchParams }: { searchParams: Promise<{ key?: string }> }) {
  if (!devOutboxOpen((await searchParams).key)) notFound();
  const [t, locale, messages] = await Promise.all([getTranslations('dev'), getLocale(), devOutbox()]);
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
          {messages.map((m) => (
            <li key={m.id} className="flex flex-col gap-2 rounded-card border border-line bg-surface p-4">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[12.5px] text-muted">
                <span>
                  {t('to')}: <b className="text-ink">{ltr(formatSaudiMobile(m.to))}</b>
                </span>
                <span>
                  {t('sentAt')}: {formatDateTime(m.createdAt, locale)}
                </span>
              </div>
              <p className="m-0 whitespace-pre-wrap" dir="auto" data-testid="outbox-body">
                {m.body}
              </p>
            </li>
          ))}
        </ol>
      )}
    </main>
  );
}
