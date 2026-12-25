import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { ActionForm, FormMessage } from '@/components/forms/ActionForm';
import { SubmitButton } from '@/components/forms/fields';
import type { FormAction } from '@/components/forms/state';
import { relDay } from '@/components/orders/text';
import { ButtonLink } from '@/components/ui/Button';
import { Card, CardTable } from '@/components/ui/Card';
import { Chip } from '@/components/ui/Chip';
import { Icon } from '@/components/ui/Icon';
import { Note } from '@/components/ui/Note';
import { riyadhDay } from '@/domain/calendar';
import { keepsStock } from '@/domain/modules/stock/access';
import { writeSaid } from '@/domain/modules/stock/said';
import { orderNumber } from '@/domain/order';
import { formatDateTime, formatMetres } from '@/i18n/format';
import { isolate, localName } from '@/i18n/text';
import { cuttingDesk, type CuttingDesk } from '@/server/modules/stock/desk';
import type { Viewer } from '@/server/permissions';
import { listOf, type StockT, type TabProps } from './text';

const LINK = 'font-bold text-info underline underline-offset-[3px] [font-variant-numeric:tabular-nums]';

/** Which orders wait to be cut and from which rolls, what somebody still has to say, and what was cut today. */
export async function CutTab({ viewer, locale, t, record, done }: TabProps & { viewer: Viewer; /** Records the cut that a card shows, for its order */ record: (itemId: string, number: number) => FormAction; /** The order whose cut was just recorded */ done: number | null }) {
  const [desk, to] = await Promise.all([cuttingDesk(viewer), getTranslations('orders')]);
  const today = riyadhDay(new Date());
  const keeps = keepsStock(viewer.role);
  const m = (cm: number) => formatMetres(cm, locale);
  const what = (o: { quantity: number; nameAr: string; nameEn: string | null }) => to('item', { quantity: o.quantity, name: localName(locale, o.nameAr, o.nameEn) });
  const just = desk.today.find((o) => o.number === done);
  return (
    <>
      {just ? (
        <Note tone="good" icon="check">
          <span role="status">{t('cut.recorded', { order: isolate(orderNumber(just.number)), metres: isolate(m(just.cm)), supplies: just.supplies ? 'yes' : 'no' })}</span>
        </Note>
      ) : null}
      {desk.unmeasured ? (
        <Note tone="late">
          {t('cut.unmeasured', { count: desk.unmeasured })}{' '}
          {keeps ? (
            <Link href="/stock/needs" className="text-inherit underline underline-offset-[3px]">
              {t('cut.typeNeeds')}
            </Link>
          ) : null}
        </Note>
      ) : null}
      {desk.ask.length ? (
        <Card title={t('cut.ask')}>
          <p className="m-0 text-muted">{t('cut.askBody')}</p>
          <Orders items={desk.ask.map((o) => ({ ...o, what: what(o), sub: t('cut.due', { day: relDay(to, o.promisedOn, today, locale) }) }))} action={t('cut.say')} />
        </Card>
      ) : null}
      {desk.unsaid.length ? (
        <Card title={t('cut.unsaid')}>
          <p className="m-0 text-muted">{t('cut.unsaidBody')}</p>
          <Orders items={desk.unsaid.map((o) => ({ ...o, itemId: `${o.number}-${o.at.getTime()}`, what: what(o), sub: [formatDateTime(o.at, locale), o.why === 'missed' ? t('cut.missed') : null].filter(Boolean).join(' · ') }))} action={t('cut.sayRoll')} />
        </Card>
      ) : null}
      <section aria-labelledby="stock-waiting" className="flex flex-col gap-3">
        <h2 id="stock-waiting" className="m-0 text-[15px] font-bold">
          {t('cut.waiting')}
        </h2>
        {desk.waiting.length ? (
          <div className="grid gap-4 wide:grid-cols-2">
            {desk.waiting.map((o) => (
              <Waiting key={o.itemId} order={o} what={what(o)} due={t('cut.due', { day: relDay(to, o.promisedOn, today, locale) })} record={keeps ? record(o.itemId, o.number) : null} locale={locale} t={t} />
            ))}
          </div>
        ) : (
          <Card>
            <p className="m-0 text-muted">{t('cut.none')}</p>
          </Card>
        )}
      </section>
      {desk.today.length ? (
        <Card title={t('cut.today')}>
          <CardTable label={t('cut.today')}>
            <table className="k-table min-w-0!">
              <thead>
                <tr>
                  <th scope="col">{t('columns.order')}</th>
                  <th scope="col">{t('columns.cloth')}</th>
                  <th scope="col">{t('columns.rolls')}</th>
                  <th scope="col" className="n">
                    {t('columns.metres')}
                  </th>
                </tr>
              </thead>
              <tbody>
                {desk.today.map((o) => (
                  <tr key={o.number}>
                    <th scope="row">
                      <Link href={`/stock/orders/${o.number}`} prefetch={false} className={LINK}>
                        <bdi dir="ltr">{orderNumber(o.number)}</bdi>
                      </Link>
                    </th>
                    <td>
                      <bdi>{localName(locale, o.clothAr, o.clothEn)}</bdi>
                    </td>
                    <td>{listOf(o.rolls, locale)}</td>
                    <td className="n">{m(o.cm)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </CardTable>
        </Card>
      ) : null}
      <Note tone="info">
        <b>{t('cut.how')}</b>
        <span className="block font-normal">{t('cut.howBody')}</span>
      </Note>
    </>
  );
}

/** Orders that somebody has to say something about, each with the way to where it is said. */
function Orders({ items, action }: { items: { itemId: string; number: number; who: string; what: string; sub: string }[]; action: string }) {
  return (
    <ul className="m-0 flex list-none flex-col p-0">
      {items.map((o) => (
        <li key={o.itemId} className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-line py-2.5 last:border-b-0 last:pb-0">
          <span className="min-w-0 flex-[1_1_200px]">
            <b className="[font-variant-numeric:tabular-nums]">
              <bdi dir="ltr">{orderNumber(o.number)}</bdi> · <bdi>{o.who}</bdi>
            </b>
            <span className="block text-[12.5px] text-muted">
              {o.what} · {o.sub}
            </span>
          </span>
          <ButtonLink href={`/stock/orders/${o.number}`} size="sm" aria-label={`${action}: ${orderNumber(o.number)}`}>
            {action}
          </ButtonLink>
        </li>
      ))}
    </ul>
  );
}

function Waiting({ order: o, what, due, record, locale, t }: { order: CuttingDesk['waiting'][number]; what: string; due: string; record: FormAction | null; locale: string; t: StockT }) {
  const m = (cm: number) => formatMetres(cm, locale);
  const { plan } = o;
  return (
    <Card
      title={
        <Link href={`/stock/orders/${o.number}`} prefetch={false} className="text-inherit underline decoration-line underline-offset-[3px] hover:decoration-ink">
          <bdi dir="ltr">{orderNumber(o.number)}</bdi> · <bdi>{o.who}</bdi>
        </Link>
      }
      actions={plan ? plan.missing ? <Chip tone="bad">{t('cut.missing', { count: plan.missing })}</Chip> : plan.lots > 1 ? <Chip tone="late">{t('cut.lots', { count: plan.lots })}</Chip> : <Chip tone="good">{t('cut.oneLot')}</Chip> : null}
    >
      <p className="m-0">
        <b>
          <bdi>{localName(locale, o.clothAr, o.clothEn)}</bdi>
        </b>
        <span className="block text-[12.5px] text-muted">
          {[what, o.cm === null ? null : m(o.cm), due, o.atCutting ? t('cut.atTable') : null].filter(Boolean).join(' · ')}
        </span>
      </p>
      {plan?.missing ? <p className="m-0 font-semibold text-bad">{t('cut.shortBody', { fits: plan.fits, pieces: o.quantity })}</p> : null}
      {plan && !plan.missing ? (
        <ul className="m-0 flex list-none flex-wrap gap-1.5 p-0">
          {plan.cuts.map((c) => (
            <li key={c.id} className="rounded-md border border-line bg-surface-2 px-3 py-1.5">
              <b>{t('roll', { number: c.number })}</b> <span className="font-semibold [font-variant-numeric:tabular-nums]">{m(c.cm)}</span>
              {c.lot ? <small className="block text-[11.5px] text-muted">{t('lot', { lot: isolate(c.lot) })}</small> : null}
            </li>
          ))}
        </ul>
      ) : null}
      {plan && !plan.missing && plan.lots > 1 ? <Note tone="late">{t('cut.lotsBody')}</Note> : null}
      {record && plan && !plan.missing ? (
        <ActionForm action={record} className="mt-auto flex flex-col gap-2">
          <input type="hidden" name="said" value={writeSaid(plan.cuts)} />
          <FormMessage />
          <SubmitButton variant="secondary" size="sm" className="self-start">
            <Icon name="scissors" size={16} />
            {t('cut.record')}
          </SubmitButton>
        </ActionForm>
      ) : null}
    </Card>
  );
}
