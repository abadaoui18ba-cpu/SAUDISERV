import { getLocale, getTranslations } from 'next-intl/server';
import type { ReactNode } from 'react';
import { Chip } from '@/components/ui/Chip';
import type { Access } from '@/domain/subscription';
import { formatDate, formatDateTime } from '@/i18n/format';
import { TrialClock } from './TrialClock';

/**
 * The design's trial ticket (decisions 299 and 300): a tag on a gold thread with the shop's name and
 * its state. During the free days: the clock, when they started and end, and how much has gone; on
 * the welcome page, the first three steps too. Locked: the design's red box, saying the shop's data
 * is kept, then what the page puts in it (how to subscribe, or how to reach Khayt). Subscribed: until when.
 */
export async function TrialTicket({
  shop,
  access,
  steps = false,
  owner = true,
  raised = false,
  now,
  children,
}: {
  shop: string;
  access: Access;
  /** The welcome page's first steps */
  steps?: boolean;
  /** Only the owner subscribes: the rest of the team is asked to tell them */
  owner?: boolean;
  /** White and lifted, on a tinted pane (the subscription page); else the page's colour, on a white card */
  raised?: boolean;
  now: Date;
  /** Inside the red box of a locked shop, under its words: the ways to subscribe or to reach Khayt */
  children?: ReactNode;
}) {
  const [t, locale] = await Promise.all([getTranslations('subscription.ticket'), getLocale()]);
  const chip =
    access.state === 'trial' ? (
      <Chip tone="good">{t('trial')}</Chip>
    ) : access.state === 'paid' ? (
      <Chip tone="good">{t('paid')}</Chip>
    ) : access.state === 'demo' ? (
      <Chip>{t('demo')}</Chip>
    ) : (
      <Chip tone="bad">{t('locked')}</Chip>
    );
  // A locked shop's red box says what happened; an open one gets a line under its name.
  const line =
    access.state === 'trial'
      ? t('running')
      : access.state === 'paid'
        ? t('paidUntil', { date: formatDate(access.endsAt, locale) })
        : access.state === 'demo'
          ? t('demoNote')
          : null;

  return (
    <section
      aria-labelledby="ticket-shop"
      className={`relative mt-12 flex flex-col gap-3.5 rounded-[6px_6px_18px_18px] border border-line px-6 pt-[46px] pb-6 max-wide:px-4 ${raised ? 'bg-surface shadow-[0_18px_40px_-24px_rgb(22_19_15/0.35)]' : 'bg-bg'}`}
    >
      {/* The gold thread the tag hangs from, and the tag's hole. */}
      <svg aria-hidden="true" viewBox="0 0 120 90" className="pointer-events-none absolute start-1/2 bottom-[calc(100%-24px)] -ms-[60px] h-[90px] w-[120px] text-tape">
        <path d="M60 74 C 20 60, 10 20, 48 6 C 86 -6, 112 30, 60 74" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
      </svg>
      <span aria-hidden="true" className="absolute start-1/2 top-4 -ms-2 size-4 rounded-full bg-ink shadow-[0_0_0_3px_var(--line)]" />

      <div className="flex flex-wrap items-baseline justify-between gap-2.5 border-b-[1.5px] border-dashed border-line pb-3">
        <b id="ticket-shop" className="min-w-0 font-display text-[1.35rem] leading-snug font-extrabold [overflow-wrap:anywhere]">
          <bdi>{shop}</bdi>
        </b>
        {chip}
      </div>
      {line ? <p className="m-0 text-[15.5px] text-muted">{line}</p> : null}

      {access.state === 'trial' ? (
        <>
          <TrialClock
            msLeft={Math.max(0, access.endsAt.getTime() - now.getTime())}
            span={access.endsAt.getTime() - access.startsAt.getTime()}
            label={t('clockLabel', { date: formatDateTime(access.endsAt, locale) })}
            labels={{ days: t('clock.days'), hours: t('clock.hours'), minutes: t('clock.minutes'), seconds: t('clock.seconds') }}
          />
          <dl className="m-0 grid grid-cols-2 gap-2.5 text-[14.5px]">
            <div>
              <dt className="text-[12.5px] text-muted">{t('started')}</dt>
              <dd className="m-0 font-semibold">{formatDateTime(access.startsAt, locale)}</dd>
            </div>
            <div>
              <dt className="text-[12.5px] text-muted">{t('ends')}</dt>
              <dd className="m-0 font-semibold">{formatDateTime(access.endsAt, locale)}</dd>
            </div>
          </dl>
          {steps ? (
            <ol aria-label={t('steps.label')} className="m-0 flex list-decimal flex-col gap-1 border-t-[1.5px] border-dashed border-line ps-[22px] pt-3.5 text-[15px] marker:font-semibold marker:text-muted">
              <li>{t('steps.setup')}</li>
              <li>{t('steps.order')}</li>
              <li>{t('steps.design')}</li>
            </ol>
          ) : null}
        </>
      ) : null}

      {!access.open ? (
        <div className="flex flex-col gap-2 rounded-[14px] border-[1.5px] border-bad bg-bad-bg p-4 text-ink">
          <b className="flex items-center gap-2 font-display text-[1.2rem] font-extrabold text-bad">
            <svg aria-hidden="true" viewBox="0 0 16 16" className="size-4 flex-none fill-current">
              <path d="M8 1a3.5 3.5 0 0 0-3.5 3.5V7H4a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1V8a1 1 0 0 0-1-1h-.5V4.5A3.5 3.5 0 0 0 8 1Zm2 6H6V4.5a2 2 0 1 1 4 0V7Z" />
            </svg>
            {t('lockTitle')}
          </b>
          <p className="m-0 text-[15px]">{t(access.state === 'paidOver' ? 'lockBodyPaid' : 'lockBody')}</p>
          {owner ? null : <p className="m-0 text-[15px] font-semibold">{t('lockStaff')}</p>}
          {children}
        </div>
      ) : null}
    </section>
  );
}
