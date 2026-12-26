import Link from 'next/link';
import { Card } from '@/components/ui/Card';
import { Chip } from '@/components/ui/Chip';
import { Note } from '@/components/ui/Note';
import { Rows } from '@/components/ui/Rows';
import { RECORD_ORDERS, type Verdict } from '@/domain/modules/buy/record';
import { purchaseNumber } from '@/domain/order';
import { formatDate, formatMoney } from '@/i18n/format';
import { recordPage } from '@/server/modules/buy/record';
import type { Viewer } from '@/server/permissions';
import { countText, LINK, nameOf, NUMBER_LINK, type TabProps } from './text';

const TONE: Record<Verdict, 'good' | 'late' | 'idle'> = { good: 'good', earlier: 'late', check: 'late', unknown: 'idle' };

/** Each supplier by its own orders here: on time, how long it takes, what came short or flawed; and what went back. */
export async function RecordTab({ viewer, locale, t }: TabProps & { viewer: Viewer }) {
  const { suppliers, returns } = await recordPage(viewer);
  return (
    <>
      <Note tone="info">{t('record.how', { count: RECORD_ORDERS })}</Note>
      {suppliers.length ? (
        <Rows
          label={t('tabs.record')}
          columns={[
            { key: 'supplier', head: t('columns.supplier') },
            { key: 'orders', head: t('columns.orders'), n: true },
            { key: 'onTime', head: t('columns.onTime'), n: true },
            { key: 'days', head: t('columns.days'), n: true },
            { key: 'short', head: t('columns.short'), n: true },
            { key: 'flaws', head: t('columns.flaws'), n: true },
            { key: 'verdict', head: t('columns.verdict') },
          ]}
          rows={suppliers.map((s) => ({
            key: s.id,
            name: (
              <Link href={`/purchasing/suppliers/${s.id}`} prefetch={false} className={LINK}>
                {nameOf(s, locale)}
              </Link>
            ),
            cells: [
              s.record.judged,
              s.record.judged ? t('record.of', { some: s.record.onTime, all: s.record.judged }) : '—',
              s.record.days === null ? '—' : t('days', { count: Math.max(1, Math.round(s.record.days)) }),
              s.record.rolls ? t('record.of', { some: s.record.shortRolls, all: s.record.rolls }) : '—',
              s.record.rolls || s.record.flaws ? String(s.record.flaws) : '—',
            ],
            chip: <Chip tone={TONE[s.record.verdict]}>{t(`record.verdicts.${s.record.verdict}`)}</Chip>,
          }))}
        />
      ) : (
        <Card>
          <p className="m-0 text-muted">{t('suppliers.empty')}</p>
        </Card>
      )}
      <section className="flex flex-col gap-2.5">
        <h2 className="m-0 text-[15px] font-bold">{t('record.returns')}</h2>
        {returns.length ? (
          <Rows
            label={t('record.returns')}
            columns={[
              { key: 'what', head: t('columns.item') },
              { key: 'order', head: t('columns.order') },
              { key: 'supplier', head: t('columns.supplier') },
              { key: 'reason', head: t('columns.why') },
              { key: 'worth', head: t('columns.worth'), n: true },
              { key: 'date', head: t('columns.date') },
              { key: 'way', head: t('columns.way') },
            ]}
            rows={returns.map((r) => ({
              key: r.id,
              name: r.roll === null ? t('what', { goods: countText(t, r.count, r.unit), name: nameOf(r.what, locale) }) : t('record.roll', { number: r.roll, name: nameOf(r.what, locale) }),
              cells: [
                <Link key="order" href={`/purchasing/orders/${r.order}`} prefetch={false} className={NUMBER_LINK}>
                  <bdi dir="ltr">{purchaseNumber(r.order)}</bdi>
                </Link>,
                nameOf(r.supplier, locale),
                t(`reasons.${r.reason}`),
                r.worth === null ? '—' : formatMoney(r.worth, locale),
                formatDate(r.at, locale),
              ],
              chip: <Chip tone={r.way === 'swap' ? 'info' : 'idle'}>{t(`ways.${r.way}`)}</Chip>,
            }))}
          />
        ) : (
          <Card>
            <p className="m-0 text-muted">{t('record.returnsNone')}</p>
          </Card>
        )}
      </section>
    </>
  );
}
