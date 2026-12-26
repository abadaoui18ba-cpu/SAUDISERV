import Link from 'next/link';
import { occasionAction } from '@/app/(shop)/marketing/actions';
import { ActionForm, FormMessage } from '@/components/forms/ActionForm';
import { SubmitButton } from '@/components/forms/fields';
import { buttonClass, ButtonLink } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Chip } from '@/components/ui/Chip';
import { Kpi, KpiList } from '@/components/ui/Kpi';
import { orderNumber } from '@/domain/order';
import { formatDate, formatDay } from '@/i18n/format';
import { isolate, ltr } from '@/i18n/text';
import type { FamilyView, OccasionRow } from '@/server/modules/reach/occasions';
import { LINK, type ReachT, type TabProps } from './text';

/** Families, the days they need thobes by, and the boys who have grown (decision 478). */
export function FamilyTab({ view, locale, t }: TabProps & { view: FamilyView }) {
  const { perFamily, perSingle, occasions, boys } = view;
  return (
    <>
      <KpiList label={t('tabs.family')}>
        <Kpi label={t('family.families')} value={String(view.families)} sub={t('family.familiesSub')} />
        <Kpi label={t('family.perFamily')} value={perFamily === null ? '—' : String(perFamily)} sub={perSingle === null ? undefined : t('family.perSingle', { n: String(perSingle) })} />
        <Kpi label={t('family.boysDue')} value={String(view.boysDue)} sub={t('family.boysDueSub')} tone={view.boysDue ? 'late' : undefined} />
      </KpiList>
      <div className="grid items-start gap-4 wide:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <Card title={t('family.occasions')} titleId="occasions">
          <p className="m-0 max-w-[70ch] text-muted">{t('family.occasionsWhat')}</p>
          {occasions.length ? (
            <ul className="m-0 flex list-none flex-col p-0" aria-labelledby="occasions">
              {occasions.map((o) => <Occasion key={o.id} o={o} today={view.today} locale={locale} t={t} />)}
            </ul>
          ) : (
            <p className="m-0 rounded-[10px] bg-surface-2 p-3 text-muted">{t('family.noOccasions')}</p>
          )}
          <ButtonLink href="/customers" className="self-start">{t('family.findCustomer')}</ButtonLink>
        </Card>
        <Card title={t('family.boys')} titleId="boys">
          <p className="m-0 text-muted">{t('family.boysWhat')}</p>
          {boys.length ? (
            <ul className="m-0 flex list-none flex-col p-0" aria-labelledby="boys">
              {boys.map((b) => (
                <li key={b.id} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-b border-line py-2.5 last:border-b-0">
                  <span className="flex min-w-0 flex-col gap-0.5">
                    <Link href={`/customers/${b.customer.id}?p=${b.id}`} prefetch={false} className={`${LINK} font-semibold`}><bdi>{b.name}</bdi></Link>
                    <small className="text-[12.5px] text-muted">{t('family.age', { count: b.age })} · <bdi>{b.customer.name}</bdi></small>
                  </span>
                  <Chip tone="late">{t('family.measured', { count: b.months })}</Chip>
                </li>
              ))}
            </ul>
          ) : (
            <p className="m-0 rounded-[10px] bg-surface-2 p-3 text-muted">{t('family.noBoys')}</p>
          )}
          {view.boysDue > boys.length ? <p className="m-0 text-[12.5px] text-muted">{t('more', { count: view.boysDue - boys.length })}</p> : null}
        </Card>
      </div>
    </>
  );
}

/** One of them: whose, when, by when to order, and the reminder ready in the shop's own WhatsApp for those who asked for it. */
function Occasion({ o, today, locale, t }: { o: OccasionRow; today: string; locale: string; t: ReachT }) {
  const who = isolate(o.customer.name), passed = o.before < today;
  return (
    <li className="flex flex-col gap-2 border-b border-line py-3 last:border-b-0">
      <span className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <span className="min-w-0">
          <b>{t(`occasion.kinds.${o.kind}`)}</b> · <Link href={`/customers/${o.customer.id}`} prefetch={false} className={LINK}><bdi>{o.customer.name}</bdi></Link>
        </span>
        <span className="font-semibold">{formatDay(o.day, locale, true)}</span>
      </span>
      <span className="flex flex-wrap items-center gap-2 text-[13px] text-muted">
        <span>{t('pieces', { count: o.pieces })}</span>
        {o.order !== null ? (
          <Chip tone="good"><span>{t('family.ordered')} <Link href={`/orders/${o.order}`} prefetch={false} className={LINK}>{ltr(orderNumber(o.order))}</Link></span></Chip>
        ) : (
          <Chip tone={passed ? 'bad' : 'late'}>{passed ? t('family.hurry') : t('family.orderBy', { day: formatDay(o.before, locale) })}</Chip>
        )}
        {o.note ? <span dir="auto" className="min-w-0 [overflow-wrap:anywhere]">{o.note}</span> : null}
      </span>
      <span className="flex flex-wrap items-center gap-2">
        {o.order === null && o.href ? (
          o.remindedAt ? (
            <small className="text-[12.5px] text-muted">{t('family.reminded', { date: formatDate(o.remindedAt, locale) })}</small>
          ) : (
            <>
              <a href={o.href} target="_blank" rel="noreferrer" className={buttonClass('primary', 'sm')} aria-label={t('family.remindOf', { name: who })}>{t('family.remind')}</a>
              <ActionForm action={occasionAction.bind(null, o.id, 'reminded')}>
                <SubmitButton variant="secondary" size="sm" label={t('family.didOf', { name: who })}>{t('family.did')}</SubmitButton>
                <FormMessage />
              </ActionForm>
            </>
          )
        ) : null}
        {o.order === null ? <ButtonLink href={`/orders/new?customer=${o.customer.id}`} size="sm" prefetch={false} aria-label={t('family.orderOf', { name: who })}>{t('family.order')}</ButtonLink> : null}
        <ActionForm action={occasionAction.bind(null, o.id, 'closed')}>
          <SubmitButton variant="quiet" size="sm" label={t('family.asideOf', { name: who })}>{t('family.aside')}</SubmitButton>
          <FormMessage />
        </ActionForm>
      </span>
      {o.href === null && o.order === null ? <small className="text-[12.5px] text-muted">{t('family.noReminder')}</small> : null}
    </li>
  );
}
