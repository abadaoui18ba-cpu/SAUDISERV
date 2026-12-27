import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { relDay } from '@/components/orders/text';
import { ButtonLink } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Icon } from '@/components/ui/Icon';
import { Kpi, KpiList } from '@/components/ui/Kpi';
import { Rows } from '@/components/ui/Rows';
import { riyadhDay } from '@/domain/calendar';
import { buys } from '@/domain/modules/buy/access';
import { isOnTheWay } from '@/domain/modules/buy/order';
import { purchaseNumber } from '@/domain/order';
import { formatDate, formatMoney } from '@/i18n/format';
import { orderList, type OrderRow } from '@/server/modules/buy/orders';
import type { Viewer } from '@/server/permissions';
import { nameOf, NUMBER_LINK, OrderChip, shortDay, totalText, whatText, type BuyT, type TabProps } from './text';

/** The purchase orders: what is on its way, with what it comes to and what is owed, then what came before. */
export async function OrdersTab({ viewer, locale, t, before }: TabProps & { viewer: Viewer; before: number | null }) {
  const [data, to] = await Promise.all([orderList(viewer, before), getTranslations('orders')]);
  const today = riyadhDay(new Date());
  const owner = buys(viewer.role);
  const none = !data.open.length && !data.past.length && before === null;
  if (none) {
    return owner ? (
      <Start suppliers={data.suppliers} t={t} />
    ) : (
      <Card>
        <p className="m-0 text-muted">{t('orders.cutterNone')}</p>
      </Card>
    );
  }
  const { coming, money } = data;
  const rows = (orders: readonly OrderRow[]) =>
    orders.map((o) => ({
      key: String(o.number),
      name: (
        <span className="flex flex-col">
          <Link href={`/purchasing/orders/${o.number}`} prefetch={false} className={NUMBER_LINK}>
            <bdi dir="ltr">{purchaseNumber(o.number)}</bdi>
          </Link>
          <small className="text-[12.5px] font-normal text-muted">{formatDate(o.createdAt, locale)}</small>
        </span>
      ),
      cells: [
        nameOf(o.supplier, locale),
        whatText(t, o.lines, locale),
        ...(owner ? [o.totals ? totalText(t, o.totals, locale) : '—'] : []),
        o.state === 'cancelled' ? '—' : o.doneAt ? <span key="arrival" className="whitespace-nowrap">{shortDay(riyadhDay(o.doneAt), today, locale)}</span> : relDay(to, o.expectedOn, today, locale),
      ],
      chip: <OrderChip state={o.state} late={o.late} t={t} />,
      action: isOnTheWay(o.state) ? (
        <ButtonLink href={`/purchasing/orders/${o.number}/receive`} variant="primary" size="sm" prefetch={false} aria-label={`${t('orders.receive')}: ${purchaseNumber(o.number)}`}>
          {t('orders.receive')}
        </ButtonLink>
      ) : o.state === 'draft' ? (
        <ButtonLink href={`/purchasing/orders/${o.number}`} size="sm" prefetch={false} aria-label={`${t('orders.send')}: ${purchaseNumber(o.number)}`}>
          {t('orders.send')}
        </ButtonLink>
      ) : null,
    }));
  const columns = [
    { key: 'order', head: t('columns.order') },
    { key: 'supplier', head: t('columns.supplier') },
    { key: 'what', head: t('columns.what') },
    ...(owner ? [{ key: 'total', head: t('columns.total'), n: true }] : []),
    { key: 'arrival', head: t('columns.arrival') },
    { key: 'state', head: t('columns.state') },
  ];
  return (
    <>
      {before === null ? (
        <KpiList label={t('orders.figures')}>
          <Kpi
            label={t('orders.coming')}
            value={coming.count}
            tone={coming.late ? 'bad' : undefined}
            sub={coming.late ? t('orders.comingLate', { count: coming.late }) : coming.next ? t('orders.comingNext', { day: relDay(to, coming.next, today, locale) }) : t('orders.comingNone')}
          />
          {money ? (
            <>
              <Kpi label={t('orders.value')} value={formatMoney(money.coming, locale)} sub={t('orders.valueHow')} />
              <Kpi label={t('orders.owed')} value={formatMoney(money.owed, locale)} tone={money.late ? 'bad' : undefined} sub={money.late ? t('orders.owedLate', { count: money.late }) : t('orders.owedOk')} href="/purchasing?tab=bills" />
              <Kpi label={t('orders.month')} value={formatMoney(money.month, locale)} sub={t('orders.monthHow')} />
            </>
          ) : null}
        </KpiList>
      ) : null}
      {before === null ? (
        <section className="flex flex-col gap-2.5">
          <h2 className="m-0 text-[15px] font-bold">{t('orders.open')}</h2>
          {data.open.length ? (
            <Rows label={t('orders.open')} columns={columns} rows={rows(data.open)} />
          ) : (
            <Card>
              <p className="m-0 text-muted">{t('orders.openNone')}</p>
            </Card>
          )}
        </section>
      ) : null}
      {data.past.length ? (
        <section className="flex flex-col gap-2.5">
          <h2 className="m-0 text-[15px] font-bold">{t('orders.past')}</h2>
          <Rows label={t('orders.past')} columns={columns} rows={rows(data.past)} />
        </section>
      ) : null}
      {data.older !== null || before !== null ? (
        <div className="flex flex-wrap gap-2">
          {before !== null ? <ButtonLink href="/purchasing">{t('newest')}</ButtonLink> : null}
          {data.older !== null ? (
            <ButtonLink href={`/purchasing?before=${data.older}`} prefetch={false}>
              {t('older')}
            </ButtonLink>
          ) : null}
        </div>
      ) : null}
    </>
  );
}

/** What a shop does first: a supplier, an order, its goods. */
function Start({ suppliers, t }: { suppliers: number; t: BuyT }) {
  const steps = [
    { key: 'supplier', href: '/purchasing/suppliers/new', done: suppliers > 0 },
    { key: 'order', href: '/purchasing/orders/new', done: false },
    { key: 'receive', href: null, done: false },
  ] as const;
  const next = steps.find((s) => !s.done);
  return (
    <Card title={t('start.title')}>
      <p className="m-0 text-muted">{t('start.lead')}</p>
      <ol className="m-0 flex list-none flex-col gap-3 p-0">
        {steps.map((s, i) => (
          <li key={s.key} className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <span className={`grid size-7 flex-none place-items-center rounded-full font-bold ${s.done ? 'bg-good-bg text-good' : 'bg-idle-bg text-idle'}`}>{s.done ? <Icon name="check" size={16} /> : i + 1}</span>
            <span className="min-w-0 flex-[1_1_220px]">
              <b>{t(`start.${s.key}`)}</b>
              <span className="block text-muted">{t(`start.${s.key}Body`)}</span>
            </span>
            {s.done ? (
              <span className="font-semibold text-good">{t('start.done')}</span>
            ) : s.href ? (
              <ButtonLink href={s.href} variant={s === next ? 'primary' : 'secondary'} size={s === next ? 'md' : 'sm'}>
                {t(s.key === 'supplier' ? 'suppliers.new' : 'orders.new')}
              </ButtonLink>
            ) : null}
          </li>
        ))}
      </ol>
    </Card>
  );
}
