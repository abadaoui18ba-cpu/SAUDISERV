import Link from 'next/link';
import { remindedAction } from '@/app/(shop)/accounts/actions';
import { ActionForm, FormMessage } from '@/components/forms/ActionForm';
import { SubmitButton } from '@/components/forms/fields';
import { CustomerName } from '@/components/orders/CustomerName';
import { buttonClass, ButtonLink } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Chip } from '@/components/ui/Chip';
import { Kpi, KpiList } from '@/components/ui/Kpi';
import { Rows } from '@/components/ui/Rows';
import { AGES, ageOf, OWED_LATE_DAYS } from '@/domain/modules/books/owed';
import { orderNumber } from '@/domain/order';
import { formatDate, formatDay, formatMoney } from '@/i18n/format';
import { isolate, ltr } from '@/i18n/text';
import type { OwedView } from '@/server/modules/books/owed';
import { LINK, type TabProps } from './text';

/** Orders handed over that aren't paid in full, by how long ago, and a reminder ready to send (decision 464). */
export function OwedTab({ view, locale, t }: TabProps & { view: OwedView }) {
  const money = (n: number) => formatMoney(n, locale), total = view.orders.reduce((s, o) => s + o.balance, 0);
  if (!view.orders.length) return <Card><p className="m-0 text-muted">{t('owed.empty')}</p></Card>;
  return (
    <>
      <KpiList label={t('tabs.owed')} wide>
        <Kpi label={t('owed.total')} value={money(total)} sub={t('orderCount', { count: view.orders.length })} />
        {AGES.map((age) => {
          const sum = view.orders.filter((o) => ageOf(o.days) === age).reduce((s, o) => s + o.balance, 0);
          return <Kpi key={age} label={t(`owed.ages.${age}`)} value={money(sum)} tone={sum && age !== 'new' ? (age === 'old' ? 'bad' : 'late') : undefined} />;
        })}
      </KpiList>
      <Rows
        label={t('owed.list')}
        columns={[{ key: 'order', head: t('owed.order') }, { key: 'on', head: t('owed.deliveredOn') }, { key: 'balance', head: t('owed.balance'), n: true }, { key: 'state', head: t('owed.state') }]}
        rows={view.orders.map((o) => ({
          key: o.id,
          name: (
            <span className="flex min-w-0 flex-col gap-0.5">
              <Link href={`/orders/${o.number}`} prefetch={false} className={`${LINK} font-semibold`}>{ltr(orderNumber(o.number))}</Link>
              <small className="text-[12.5px] font-normal text-muted"><CustomerName name={o.customer} walkIn={o.walkIn} />{o.company ? <> · {t('owed.company')}</> : null}</small>
            </span>
          ),
          cells: [
            <span key="on" className="flex flex-col">{formatDay(o.deliveredOn, locale)}<small className="text-[12.5px] text-muted">{t('owed.ago', { count: o.days })}</small></span>,
            <b key="balance">{money(o.balance)}</b>,
          ],
          chip: o.days > OWED_LATE_DAYS ? <Chip tone="bad">{t('owed.late')}</Chip> : <Chip tone="late">{t('owed.unpaid')}</Chip>,
          action: (
            <span className="flex flex-wrap items-center justify-end gap-2 max-wide:justify-start">
              {o.reminded ? <small className="text-[12.5px] text-muted">{t('owed.reminded', { date: formatDate(o.reminded.at, locale) })}</small> : null}
              {o.url ? (
                <>
                  <a href={o.url} target="_blank" rel="noreferrer" className={buttonClass('secondary', 'sm')} aria-label={t('owed.remindOf', { name: isolate(o.customer) })}>{t('owed.remind')}</a>
                  <ActionForm action={remindedAction.bind(null, o.id)}>
                    <SubmitButton variant="secondary" size="sm" label={t('owed.sentOf', { name: isolate(o.customer) })}>{t('owed.sent')}</SubmitButton>
                    <FormMessage />
                  </ActionForm>
                </>
              ) : <small className="text-[12.5px] text-muted">{t('owed.noMobile')}</small>}
              <ButtonLink href={`/orders/${o.number}?tab=payments#record-payment`} size="sm" prefetch={false} aria-label={t('owed.payOf', { order: ltr(orderNumber(o.number)) })}>{t('owed.pay')}</ButtonLink>
            </span>
          ),
        }))}
      />
      <p className="m-0 max-w-[80ch] text-[12.5px] text-muted">{t('owed.what')}</p>
    </>
  );
}
