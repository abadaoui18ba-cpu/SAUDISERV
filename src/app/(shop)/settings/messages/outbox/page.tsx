import type { Metadata } from 'next';
import { getLocale, getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { ActionForm, FormMessage } from '@/components/forms/ActionForm';
import { SubmitButton } from '@/components/forms/fields';
import { MessageItem, placeholderLabels } from '@/components/messages/MessageItem';
import { MessagesNav } from '@/components/messages/MessagesNav';
import { Card } from '@/components/ui/Card';
import { SegLinks } from '@/components/ui/SegLinks';
import { designNumber } from '@/domain/design';
import { orderNumber } from '@/domain/order';
import { localName } from '@/i18n/text';
import { OUTBOX_FILTERS, OUTBOX_PAGE, outbox, type OutboxFilter, type OutboxRow } from '@/server/messages';
import { requireSection } from '@/server/viewer';
import { retryMessageAction, stopMessageAction } from '../actions';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('customerMessages.outbox'))('title') };
}

const isFilter = (value: unknown): value is OutboxFilter => typeof value === 'string' && (OUTBOX_FILTERS as readonly string[]).includes(value);
const filterHref = (f: OutboxFilter) => (f === 'all' ? '/settings/messages/outbox' : `/settings/messages/outbox?show=${f}`);

/**
 * The outbox: every message to a customer, newest first, where it stands and why one didn't go.
 * A failed message can be tried again; one still waiting can be stopped, or sent from here when
 * the shop sends its messages itself (decision 342).
 */
export default async function OutboxPage({ searchParams }: { searchParams: Promise<{ show?: string }> }) {
  const viewer = await requireSection('settings');
  const { show } = await searchParams;
  const filter: OutboxFilter = isFilter(show) ? show : 'all';
  const [t, locale, view, labels] = await Promise.all([getTranslations('customerMessages'), getLocale(), outbox(viewer, filter), placeholderLabels()]);

  const title = (row: OutboxRow) =>
    row.kind === 'marketing' && row.templateName ? `${t('kinds.marketing')}: ${localName(locale, row.templateName.nameAr, row.templateName.nameEn)}` : t(`kinds.${row.kind}`);

  return (
    <>
      <MessagesNav current="outbox" failed={view.counts.failed} byHand={view.byHand} />
      <Card title={t('outbox.title')} titleId="outbox-title">
        <p className="m-0 text-muted">{t('outbox.lead')}</p>
        <SegLinks
          label={t('outbox.filterLabel')}
          items={OUTBOX_FILTERS.map((f) => ({
            key: f,
            href: filterHref(f),
            label: t(f === 'waiting' && view.byHand ? 'byHand.waiting' : `outbox.filters.${f}`, { count: view.counts[f] }),
            current: f === filter,
          }))}
        />
        {view.rows.length === 0 ? (
          <p className="m-0 text-muted">{t(filter === 'waiting' && view.byHand ? 'byHand.none' : `outbox.empty.${filter}`)}</p>
        ) : (
          <ol aria-labelledby="outbox-title" className="m-0 flex list-none flex-col p-0">
            {view.rows.map((row) => (
              <MessageItem
                key={row.id}
                message={row}
                labels={labels}
                title={title(row)}
                hand
                about={
                  <>
                    {row.customer.deleted ? (
                      <span className="text-muted">{t('outbox.deletedCustomer')}</span>
                    ) : (
                      <Link href={`/customers/${row.customer.id}`} className="text-ink underline-offset-4">
                        <bdi>{row.customer.name}</bdi>
                      </Link>
                    )}
                    {row.order ? (
                      <Link href={`/orders/${row.order.number}`} className="text-ink underline-offset-4">
                        <bdi dir="ltr">{orderNumber(row.order.number)}</bdi>
                      </Link>
                    ) : row.design ? (
                      <Link href={`/studio/${row.design.id}`} className="text-ink underline-offset-4">
                        <bdi dir="ltr">{designNumber(row.design.number)}</bdi>
                      </Link>
                    ) : null}
                  </>
                }
                actions={
                  row.status === 'failed' || (row.status === 'queued' && !row.task) ? (
                    <ActionForm
                      action={(row.status === 'failed' ? retryMessageAction : stopMessageAction).bind(null, row.id)}
                      className="flex flex-wrap items-center gap-2"
                    >
                      <input type="hidden" name="show" value={filter} />
                      <SubmitButton variant={row.status === 'failed' ? 'secondary' : 'danger'} size="sm">
                        {row.status === 'failed' ? t('outbox.tryAgain') : t('outbox.dontSend')}
                      </SubmitButton>
                      <FormMessage />
                    </ActionForm>
                  ) : null
                }
              />
            ))}
          </ol>
        )}
        {view.more ? <p className="m-0 text-[12.5px] text-muted">{t('outbox.more', { count: OUTBOX_PAGE })}</p> : null}
      </Card>
    </>
  );
}
