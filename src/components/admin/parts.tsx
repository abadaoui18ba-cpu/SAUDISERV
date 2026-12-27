import { getLocale, getTranslations } from 'next-intl/server';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { buttonClass } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import { Note } from '@/components/ui/Note';
import { formatSaudiMobile, whatsappUrl } from '@/domain/phone';
import { formatDate, formatDateTime, formatMoney } from '@/i18n/format';
import { localName, ltr } from '@/i18n/text';
import type { AdminEventRow } from '@/server/admin/activity';
import { ACTION_KEY, contactOf, personLabel, type Done } from './text';

/** The answer of the action just taken, at the top of the page it came back to. */
export async function DoneNote({ done }: { done: Done | null }) {
  if (!done) return null;
  const t = await getTranslations('admin.done');
  return (
    <div role="status">
      <Note tone="good" icon="check">
        {t(done)}
      </Note>
    </div>
  );
}

/** A mobile number Khayt's team can reach someone on (decision 377): it calls, and WhatsApp opens beside it. */
export async function MobileLinks({ mobile, className = '' }: { mobile: string; className?: string }) {
  const t = await getTranslations('admin.common');
  const number = ltr(formatSaudiMobile(mobile));
  const chat = whatsappUrl(mobile);
  const link = 'text-info underline underline-offset-[3px]';
  return (
    <span className={`inline-flex flex-wrap items-baseline gap-x-2.5 [font-variant-numeric:tabular-nums] ${className}`}>
      <a href={`tel:${mobile}`} className={`whitespace-nowrap ${link}`}>
        {number}
      </a>
      {chat ? (
        <a href={chat} target="_blank" rel="noopener noreferrer" className={link}>
          {t('whatsapp')}
          <span className="sr-only"> {number}</span>
        </a>
      ) : null}
    </span>
  );
}

/**
 * A list's search box: a plain GET form, so the address keeps the search and the filter (and the
 * plan, for the shops), and the list can be shared or reloaded. Clearing keeps the filter.
 */
export async function SearchBox({
  action,
  label,
  hint,
  value,
  filter,
  plan = null,
}: {
  action: string;
  label: string;
  hint: string;
  value: string;
  filter: string;
  plan?: string | null;
}) {
  const t = await getTranslations('admin.common');
  const kept = new URLSearchParams();
  if (filter !== 'all') kept.set('filter', filter);
  if (plan) kept.set('plan', plan);
  const clear = kept.size ? `${action}?${kept.toString()}` : action;
  return (
    <form role="search" action={action} method="get" className="flex flex-wrap items-end gap-2">
      {filter !== 'all' ? <input type="hidden" name="filter" value={filter} /> : null}
      {plan ? <input type="hidden" name="plan" value={plan} /> : null}
      <div className="flex min-w-0 flex-[1_1_260px] flex-col gap-1">
        <label htmlFor="admin-search" className="text-xs font-semibold text-muted">
          {label}
        </label>
        <input
          id="admin-search"
          type="search"
          name="q"
          defaultValue={value}
          maxLength={200}
          aria-describedby="admin-search-hint"
          className="min-h-10 w-full rounded-lg border border-line bg-surface px-2.5 text-ink placeholder:text-muted max-wide:min-h-11 max-wide:text-base"
        />
        <p id="admin-search-hint" className="m-0 text-[12.5px] text-muted">
          {hint}
        </p>
      </div>
      <div className="flex gap-2 pb-[22px]">
        <button type="submit" className={buttonClass('secondary')}>
          <Icon name="search" size={16} />
          {t('search')}
        </button>
        {value ? (
          <Link href={clear} className={buttonClass('quiet')}>
            {t('clear')}
          </Link>
        ) : null}
      </div>
    </form>
  );
}

/** Newer and older pages of a list. */
export async function Pager({ page, newer, older }: { page: number; newer: string | null; older: string | null }) {
  if (!newer && !older) return null;
  const t = await getTranslations('admin.common');
  return (
    <nav aria-label={t('page', { page })} className="flex flex-wrap items-center gap-2">
      {newer ? (
        <Link href={newer} className={buttonClass('secondary', 'sm')}>
          {t('newer')}
        </Link>
      ) : null}
      {older ? (
        <Link href={older} className={buttonClass('secondary', 'sm')}>
          {t('older')}
        </Link>
      ) : null}
      <span className="text-[12.5px] text-muted">{t('page', { page })}</span>
    </nav>
  );
}

/** Khayt's own record (decision 285), newest first: when, who, and what, with the reason given. */
export async function EventList({ rows, label }: { rows: AdminEventRow[]; label: string }) {
  const [t, locale] = await Promise.all([getTranslations('admin.activity'), getLocale()]);
  if (rows.length === 0) return <p className="m-0 text-muted">{t('empty')}</p>;
  return (
    <ol aria-label={label} className="m-0 flex list-none flex-col p-0">
      {rows.map((e) => {
        // What it was done to opens on its page, while it still exists (a plan is never deleted).
        const href = e.action.startsWith('shop.')
          ? e.shop
            ? `/admin/shops/${e.shop.id}`
            : null
          : e.action.startsWith('plan.')
            ? e.plan?.id
              ? `/admin/subscription/plans/${e.plan.id}`
              : null
            : e.account
              ? `/admin/accounts/${e.account.id}`
              : null;
        const link = (chunks: ReactNode) =>
          href ? (
            <Link href={href} prefetch={false} className="font-semibold text-info underline underline-offset-[3px]">
              <bdi>{chunks}</bdi>
            </Link>
          ) : (
            <bdi>{chunks}</bdi>
          );
        const shop = e.shop ? localName(locale, e.shop.nameAr, e.shop.nameEn) : t('goneShop');
        const account = e.account ? personLabel(e.account) : t('goneAccount');
        const plan = e.plan ? localName(locale, e.plan.nameAr, e.plan.nameEn) : '';
        return (
          <li key={e.id} className="flex flex-col gap-0.5 border-b border-line py-2.5 first:pt-0 last:border-b-0 last:pb-0">
            <span>{t.rich(`actions.${ACTION_KEY[e.action]}`, { shop, account, plan, link })}</span>
            <span className="text-[12.5px] text-muted">
              {formatDateTime(e.at, locale)} · <bdi>{e.admin ? personLabel(e.admin) : t('someone')}</bdi>
              {e.admin?.name && (e.admin.email || e.admin.mobile) ? <span className="sr-only"> ({contactOf(e.admin)})</span> : null}
            </span>
            {e.reason ? <span className="text-[13px] whitespace-pre-line">{t('reason', { reason: e.reason })}</span> : null}
            {e.sessions !== null && e.action !== 'account.enable' ? <span className="text-[13px] text-muted">{t('sessions', { count: e.sessions })}</span> : null}
            {e.action === 'shop.plan' && e.plan ? (
              <span className="flex flex-wrap gap-x-2 text-[13px] text-muted">
                <span>{t.rich('planNow', { plan, b: (c) => <bdi>{c}</bdi> })}</span>
                {e.planReference ? <span className="[overflow-wrap:anywhere]">{t.rich('reference', { reference: e.planReference, b: (c) => <bdi>{c}</bdi> })}</span> : null}
              </span>
            ) : null}
            {e.subscription ? (
              <span className="flex flex-wrap gap-x-2 text-[13px] text-muted">
                {e.plan ? <span>{t.rich('planNow', { plan, b: (c) => <bdi>{c}</bdi> })}</span> : null}
                <span>
                  {e.subscription.days !== null
                    ? t('days', { days: e.subscription.days, date: formatDate(e.subscription.until, locale) })
                    : t('payment', { period: e.subscription.period ?? 'month', date: formatDate(e.subscription.until, locale) })}
                </span>
                {e.subscription.amount !== null ? <span>{t('amount', { amount: formatMoney(e.subscription.amount, locale) })}</span> : null}
                {e.subscription.reference ? (
                  <span className="[overflow-wrap:anywhere]">{t.rich('reference', { reference: e.subscription.reference, b: (c) => <bdi>{c}</bdi> })}</span>
                ) : null}
              </span>
            ) : null}
          </li>
        );
      })}
    </ol>
  );
}
