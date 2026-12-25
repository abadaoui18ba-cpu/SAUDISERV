import { getTranslations } from 'next-intl/server';
import type { ReactNode } from 'react';
import { productionAction } from '@/app/actions/production';
import { PieceButton, PieceForm, ProductionForms } from '@/components/production/forms';
import { ButtonLink } from '@/components/ui/Button';
import { FAILED_MESSAGE_DAYS, type Overload, type SeasonNotice } from '@/domain/dashboard';
import { orderNumber } from '@/domain/order';
import { formatMoney } from '@/i18n/format';
import { isolate, localName } from '@/i18n/text';
import type { Dashboard } from '@/server/dashboard';
import type { WorkerLoad } from '@/server/production';

type Tone = 'bad' | 'warn' | 'info' | 'season';

/** The prototype's `.in` edges: red for what blocks work, amber to check, blue to know, the tape for the season. */
const EDGE: Record<Tone, string> = { bad: 'border-s-bad', warn: 'border-s-late', info: 'border-s-info', season: 'border-s-tape' };

interface Suggestion {
  key: string;
  tone: Tone;
  title: string;
  body: string;
  action: ReactNode;
}

export interface SuggestionsData {
  overloads: Overload<WorkerLoad>[];
  /** Ready orders not collected days after their date, and what is still to pay on them */
  uncollected: { orders: number; toCollect: number };
  designs: Dashboard['designs'];
  failedMessages: number | null;
  owedInvoices: Dashboard['owedInvoices'];
  modules: Dashboard['modules'];
  season: SeasonNotice | null;
}

/**
 * "Suggestions" (the prototype's "Assistant: what to do now", brief section 8): plain rules over
 * the shop's own data, each with the one step that answers it. Moving a piece to the worker with
 * less work is done here, for those who assign work; every other step opens its screen.
 */
export async function Suggestions({ data, locale, may }: { data: SuggestionsData; locale: string; may: { assign: boolean; offers: boolean } }) {
  const [t, to] = await Promise.all([getTranslations('dashboard.suggestions'), getTranslations('orders')]);
  const name = (w: WorkerLoad) => isolate(localName(locale, w.nameAr, w.nameEn));
  const list: Suggestion[] = [];

  for (const o of data.overloads) {
    const stage = to(`stages.${o.stage}`);
    list.push({
      key: `overloaded:${o.stage}`,
      tone: 'bad',
      title: t('overloaded.title', { name: name(o.busy) }),
      body: t('overloaded.body', {
        pieces: o.busy.pieces,
        stage,
        days: o.days,
        other: name(o.free),
        otherPieces: o.free.pieces,
        number: isolate(orderNumber(o.move.orderNumber)),
        quantity: o.move.quantity,
      }),
      action: may.assign ? (
        <PieceForm itemId={o.move.itemId} from={o.stage} change="assign" fields={{ workerId: o.free.id }}>
          <PieceButton>{t('overloaded.action', { name: name(o.free) })}</PieceButton>
        </PieceForm>
      ) : null,
    });
  }
  if (data.failedMessages) {
    list.push({
      key: 'failed',
      tone: 'bad',
      title: t('failed.title', { count: data.failedMessages }),
      body: t('failed.body', { days: FAILED_MESSAGE_DAYS }),
      action: <Action href="/settings/messages/outbox?show=failed">{t('failed.action')}</Action>,
    });
  }
  for (const alert of data.modules) {
    list.push({
      key: alert.key,
      tone: alert.key === 'einvExpired' || alert.key === 'einvNeeds' ? 'bad' : 'warn',
      title: t(`modules.${alert.key}.title`, { count: alert.count }),
      body: t(`modules.${alert.key}.body`),
      action: <Action href={alert.href}>{t(`modules.${alert.key}.action`)}</Action>,
    });
  }
  const owed = data.owedInvoices;
  if (owed) {
    const unsaid = owed.vat === 'unsaid';
    list.push({
      key: 'invoices',
      tone: 'warn',
      title: t('invoices.title', { count: owed.count }),
      body: t(unsaid ? 'invoices.unsaid' : owed.ready === owed.count ? 'invoices.ready' : 'invoices.missing'),
      action: <Action href={unsaid ? '/settings/shop' : '/finance'}>{t(unsaid ? 'invoices.shop' : 'invoices.action')}</Action>,
    });
  }
  if (data.uncollected.orders) {
    list.push({
      key: 'ready',
      tone: 'info',
      title: t('ready.title', { count: data.uncollected.orders }),
      body: data.uncollected.toCollect > 0 ? t('ready.body', { amount: formatMoney(data.uncollected.toCollect, locale) }) : t('ready.bodyPaid'),
      action: <Action href="/orders?f=ready">{t('ready.action')}</Action>,
    });
  }
  const waiting = data.designs?.unanswered;
  if (waiting?.count && waiting.oldest) {
    list.push({
      key: 'waiting',
      tone: 'info',
      title: t('waiting.title', { count: waiting.count }),
      body: t('waiting.body', { name: isolate(waiting.oldest.personName) }),
      action: <Action href={`/studio/${waiting.oldest.id}`}>{t('waiting.action')}</Action>,
    });
  }
  const measure = data.designs?.toMeasure[0];
  if (measure) {
    const stale = measure.freshness === 'stale';
    list.push({
      key: 'measure',
      tone: 'warn',
      title: t(stale ? 'measure.stale' : 'measure.missing', { name: isolate(measure.personName) }),
      body: t(stale ? 'measure.staleBody' : 'measure.missingBody'),
      action: <Action href={`/studio/${measure.id}`}>{t('measure.action')}</Action>,
    });
  }
  if (data.season) {
    list.push({
      key: 'season',
      tone: 'season',
      title: t(`${data.season.kind}.title`, { days: data.season.days }),
      body: t(`${data.season.kind}.body`),
      action: may.offers ? <Action href="/settings/messages?offer=new#new-offer">{t('offer')}</Action> : null,
    });
  }

  const items = (
    <ul aria-labelledby="suggestions" className="m-0 grid list-none grid-cols-[repeat(auto-fit,minmax(min(100%,250px),1fr))] gap-2.5 p-0">
      {list.map((s) => (
        <li key={s.key} className={`flex min-w-0 flex-col items-start gap-1.5 rounded-lg border border-s-4 border-line bg-surface p-3 ${EDGE[s.tone]}`}>
          <h3 className="m-0 text-[14px] font-bold">{s.title}</h3>
          <p className="m-0 flex-1 text-[13px] text-muted">{s.body}</p>
          {s.action}
        </li>
      ))}
    </ul>
  );

  return (
    <section
      aria-labelledby="suggestions"
      className="flex min-w-0 flex-col gap-3 rounded-card border border-tape bg-[linear-gradient(180deg,color-mix(in_srgb,var(--tape)_9%,var(--surface)),var(--surface)_70%)] p-4"
    >
      <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
        <h2 id="suggestions" className="m-0 flex-1 text-[15px] font-bold">
          {t('title')}
        </h2>
        {list.length ? <span className="text-[12.5px] text-muted">{t('count', { count: list.length })}</span> : null}
      </div>
      {!list.length ? (
        <p className="m-0 text-muted">{t('none')}</p>
      ) : data.overloads.length && may.assign ? (
        // A move answers above the list, and the list changes once the piece has moved.
        <ProductionForms action={productionAction}>{items}</ProductionForms>
      ) : (
        items
      )}
    </section>
  );
}

function Action({ href, children }: { href: string; children: ReactNode }) {
  return (
    <ButtonLink href={href} size="sm" prefetch={false}>
      {children}
    </ButtonLink>
  );
}
