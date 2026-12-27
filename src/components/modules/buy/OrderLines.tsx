import { ClothName } from '@/components/studio/Swatch';
import { ButtonLink } from '@/components/ui/Button';
import { Card, DefinitionList } from '@/components/ui/Card';
import { Note } from '@/components/ui/Note';
import { Rows } from '@/components/ui/Rows';
import { formatMetres, formatMoney } from '@/i18n/format';
import { isolate } from '@/i18n/text';
import type { OrderPage } from '@/server/modules/buy/orders';
import { contentText, countText, nameOf, type BuyT } from './text';

/** What was ordered: how much of it came, and what each costs before VAT, with what the order comes to. The cutter's has no amounts. */
export function OrderLines({ order, owner, locale, t }: { order: OrderPage; owner: boolean; locale: string; t: BuyT }) {
  const started = order.deliveries.length > 0;
  const money = (n: number) => formatMoney(n, locale);
  const { totals } = order;
  return (
    <Card title={t('order.lines')} actions={owner && order.vatPercent ? <span className="text-[12.5px] text-muted">{t('order.pricesNet')}</span> : null}>
      <Rows
        label={t('order.lines')}
        columns={[
          { key: 'item', head: t('columns.item') },
          { key: 'ordered', head: t('columns.ordered') },
          ...(started ? [{ key: 'came', head: t('columns.came') }] : []),
          ...(owner ? [{ key: 'price', head: t('columns.price'), n: true }, { key: 'line', head: t('columns.line'), n: true }] : []),
        ]}
        rows={order.lines.map((l) => {
          const holds = contentText(t, l.content, l.kind, l.counted, locale);
          return {
            key: l.id,
            name: l.kind === 'cloth' ? <span className="block min-w-[120px]"><ClothName cloth={l} locale={locale} /></span> : <bdi>{nameOf(l, locale)}</bdi>,
            cells: [
              <span key="ordered" className="flex flex-col">
                {countText(t, l.count, l.unit)}
                {holds ? <small className="text-[12.5px] text-muted">{t('need.each', { content: holds })}</small> : null}
              </span>,
              ...(started ? [
                <span key="came" className="flex flex-col">
                  {countText(t, l.kept, l.unit)}
                  {l.toCome ? <small className="text-[12.5px] text-muted">{t('order.toCome', { goods: countText(t, l.toCome, l.unit) })}</small> : null}
                </span>,
              ] : []),
              ...(owner ? [l.price === null ? '—' : money(l.price), l.price === null ? '—' : money(l.count * l.price)] : []),
            ],
            action: owner && l.kept ? (
              <ButtonLink href={`/purchasing/orders/${order.number}/return?line=${l.id}`} size="sm" prefetch={false} aria-label={`${t('order.back')}: ${nameOf(l, locale)}`}>
                {t('order.back')}
              </ButtonLink>
            ) : null,
          };
        })}
        fit
      />
      {order.lines.map((l) =>
        l.shortage && owner ? (
          <Note key={l.id} tone="late">
            <b>{t('order.short', { name: nameOf(l, locale), metres: isolate(formatMetres(l.shortage.cm, locale)) })}</b>
            <span className="block font-normal">{l.shortage.worth === null ? t('order.shortAsk') : t('order.shortWorth', { amount: isolate(money(l.shortage.worth)) })}</span>
          </Note>
        ) : null,
      )}
      {totals ? (
        <div className="ms-auto w-full wide:w-[320px]">
          <DefinitionList
            items={[
              ...(order.vatPercent ? [{ key: 'net', term: t('fields.net'), value: money(totals.net) }, { key: 'vat', term: t('fields.vat', { percent: order.vatPercent }), value: money(totals.vat) }] : []),
              { key: 'total', term: t('fields.total'), value: money(totals.total) },
            ]}
          />
          {totals.unpriced ? <p className="m-0 text-[12.5px] text-muted">{t('fields.unpriced', { count: totals.unpriced })}</p> : null}
        </div>
      ) : null}
    </Card>
  );
}
