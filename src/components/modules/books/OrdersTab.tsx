import Link from 'next/link';
import { figuresAction } from '@/app/(shop)/accounts/actions';
import { ActionForm, FormMessage } from '@/components/forms/ActionForm';
import { SubmitButton, TextField } from '@/components/forms/fields';
import { ButtonLink } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Kpi, KpiList } from '@/components/ui/Kpi';
import { Note } from '@/components/ui/Note';
import { Rows } from '@/components/ui/Rows';
import { marginTone } from '@/domain/modules/books/price';
import { orderNumber } from '@/domain/order';
import { formatMoney, signedMoney } from '@/i18n/format';
import { isolate, ltr } from '@/i18n/text';
import type { OrderMargin, OrdersView } from '@/server/modules/books/orders';
import { Brief, LINK, MonthOf, shareText, type TabProps } from './text';

/** How many orders are listed before the rest is asked for. */
const FIRST = 40;

const INK = { bad: 'text-bad', late: 'text-late', good: 'text-good' } as const;

/** What each order handed over in the month kept of its price, the weakest first (decision 466). */
export function OrdersTab({ view, registered, goods, all, locale, t }: TabProps & { view: OrdersView; registered: boolean; /** The shop sells products too: they are in their own section */ goods: boolean; /** Every order of the month, not only the first */ all: boolean }) {
  const money = (n: number) => (n < 0 ? signedMoney(n, locale) : formatMoney(n, locale)), known = view.orders.filter((o) => o.margin !== null), worst = known[0], best = known.at(-1), shown = all ? view.orders : view.orders.slice(0, FIRST);
  const percent = (o: OrderMargin | undefined) => (!o || o.share === null ? '—' : shareText(o.share, t)), of = (o: OrderMargin | undefined) => (o ? `${ltr(orderNumber(o.number))} · ${isolate(o.customer)}` : undefined);
  return (
    <>
      <MonthOf tab="orders" month={view.month} before={view.before} after={view.after} locale={locale} t={t} />
      {known.length ? (
        <KpiList label={t('orders.list')} wide>
          <Kpi label={t('orders.average')} value={view.sum.share === null ? '—' : shareText(view.sum.share, t)} sub={t('orders.averageWhat')} />
          <Kpi label={t('orders.sum')} value={money(view.sum.margin)} sub={t('orders.sumWhat', { count: view.sum.known })} />
          {known.length > 1 ? (
            <>
              <Kpi label={t('orders.best')} value={percent(best)} sub={of(best)} tone="good" />
              <Kpi label={t('orders.worst')} value={percent(worst)} sub={of(worst)} tone={worst && marginTone(worst.share ?? 0) !== 'good' ? marginTone(worst.share ?? 0) : undefined} />
            </>
          ) : null}
        </KpiList>
      ) : null}
      {worst && worst.margin !== null && marginTone(worst.share ?? 0) === 'bad' ? (
        <Note><b>{worst.margin < 0 ? t('orders.lost', { order: ltr(orderNumber(worst.number)), amount: isolate(formatMoney(-worst.margin, locale)) }) : t('orders.low', { order: ltr(orderNumber(worst.number)), n: worst.share ?? 0 })}</b> {t('orders.lowWhat')}</Note>
      ) : null}
      {view.orders.length ? (
        <Rows
          label={t('orders.list')}
          columns={[
            { key: 'order', head: t('orders.order') }, { key: 'net', head: t(registered ? 'orders.net' : 'orders.netPlain'), n: true }, { key: 'cloth', head: t('orders.cloth'), n: true }, { key: 'work', head: t('orders.work'), n: true },
            { key: 'margin', head: t('orders.margin'), n: true }, { key: 'share', head: t('orders.share'), n: true },
          ]}
          rows={shown.map((o) => {
            const cloth = o.own ? t('orders.own') : o.cloth === null ? t('unknown') : money(o.cloth), work = o.work === null ? t('unknown') : money(o.work), kept = o.share === null ? '—' : <b key="share" className={INK[marginTone(o.share)]}>{shareText(o.share, t)}</b>;
            const name = (
              <span className="flex min-w-0 flex-col gap-0.5">
                <Link href={`/orders/${o.number}`} prefetch={false} className={`${LINK} self-start font-semibold`}>{ltr(orderNumber(o.number))}</Link>
                <small className="text-[12.5px] font-normal text-muted"><bdi>{o.customer}</bdi> · {t('pieces', { count: o.pieces })}</small>
              </span>
            );
            return {
              key: o.id, name,
              cells: [
                money(o.net), <span key="cloth" className={o.own || o.cloth === null ? 'text-muted' : undefined}>{cloth}</span>, <span key="work" className={o.work === null ? 'text-muted' : undefined}>{work}</span>, o.margin === null ? '—' : <b key="margin">{money(o.margin)}</b>, kept,
              ],
              brief: (
                <Brief
                  name={name} amount={<span className="flex flex-col items-end">{o.margin === null ? '—' : <b>{money(o.margin)}</b>}<small>{kept}</small></span>}
                  under={[`${t('orders.price')} ${isolate(money(o.net))}`, `${t('orders.cloth')} ${isolate(cloth)}`, `${t('orders.work')} ${isolate(work)}`].join(' · ')}
                />
              ),
            };
          })}
        />
      ) : (
        <Card><p className="m-0 text-muted">{t('orders.empty')}</p></Card>
      )}
      {shown.length < view.orders.length ? <ButtonLink href={`/accounts?tab=orders&month=${view.month}&all=1`} variant="secondary" className="self-start" prefetch={false}>{t('orders.all', { count: view.orders.length })}</ButtonLink> : null}
      {view.orders.length > known.length && !view.asks.cloth ? <p className="m-0 text-[12.5px] text-muted">{t('orders.notKnown')}</p> : null}
      {goods ? <p className="m-0 text-[12.5px] text-muted">{t('orders.goods')} <Link href={`/products?tab=earned&month=${view.month}`} className={LINK}>{t('orders.goodsOpen')}</Link></p> : null}
      {view.asks.cloth || view.asks.work ? (
        <Card title={t('orders.figures')} titleId="figures" className="max-w-[720px]">
          <ActionForm action={figuresAction} className="flex flex-col gap-3">
            <p className="m-0 text-muted">{t('orders.figuresWhat')}</p>
            <div className="grid gap-4 wide:grid-cols-2">
              {view.asks.cloth ? <TextField name="cloth" label={t('orders.figuresCloth')} defaultValue={typed(view.figures.cloth)} inputMode="decimal" dir="ltr" autoComplete="off" maxLength={14} /> : <input type="hidden" name="cloth" value={typed(view.figures.cloth)} />}
              {view.asks.work ? <TextField name="work" label={t('orders.figuresWork')} defaultValue={typed(view.figures.work)} inputMode="decimal" dir="ltr" autoComplete="off" maxLength={14} /> : <input type="hidden" name="work" value={typed(view.figures.work)} />}
            </div>
            <FormMessage />
            <SubmitButton variant="secondary" className="self-start">{t('orders.figuresSave')}</SubmitButton>
          </ActionForm>
        </Card>
      ) : null}
    </>
  );
}

const typed = (halalas: number | null): string => (halalas === null ? '' : String(halalas / 100));
