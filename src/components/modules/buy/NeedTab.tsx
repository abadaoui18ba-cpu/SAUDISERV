import { ButtonLink } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Icon } from '@/components/ui/Icon';
import { Note } from '@/components/ui/Note';
import { Rows } from '@/components/ui/Rows';
import { ClothName } from '@/components/studio/Swatch';
import { buys } from '@/domain/modules/buy/access';
import { formatMoney } from '@/i18n/format';
import { needList, type NeedRow } from '@/server/modules/buy/need';
import type { Viewer } from '@/server/permissions';
import { contentText, countText, nameOf, type TabProps } from './text';

/** What runs short once all that is on its way has come, by who it is bought from: an order is made of it in one press. */
export async function NeedTab({ viewer, locale, t }: TabProps & { viewer: Viewer }) {
  const groups = (await needList(viewer)) ?? [];
  const owner = buys(viewer.role);
  const amount = (row: NeedRow, quantity: number) => contentText(t, quantity, row.kind, row.counted, locale) ?? '';
  const why = (r: NeedRow): string => {
    if (r.need.reason === 'none') return t('need.none');
    const have = amount(r, Math.max(0, r.need.have));
    if (r.need.reason === 'short') return t('need.short', { missing: amount(r, -r.need.have) });
    if (r.need.reason === 'rolls') return t('need.rolls', { missing: amount(r, r.need.missing) });
    return t('need.low', { have, min: amount(r, r.min ?? 0) });
  };
  if (!groups.length) {
    return (
      <Card>
        <p className="m-0 text-muted">{t('need.empty')}</p>
      </Card>
    );
  }
  return (
    <>
      <Note tone="info">{t(owner ? 'need.how' : 'need.howCutter')}</Note>
      {groups.map((g) => (
        <Card
          key={g.supplier?.id ?? 'nobody'}
          title={g.supplier ? nameOf(g.supplier, locale) : t('need.nobody')}
          actions={
            owner ? (
              <ButtonLink href={`/purchasing/orders/new?need=1${g.supplier ? `&supplier=${g.supplier.id}` : ''}`} variant="primary" size="sm" prefetch={false}>
                <Icon name="plus" size={16} />
                {t('need.make')}
              </ButtonLink>
            ) : null
          }
        >
          {g.supplier ? null : <p className="m-0 text-muted">{t('need.nobodyBody')}</p>}
          <Rows
            label={g.supplier ? nameOf(g.supplier, locale) : t('need.nobody')}
            columns={[
              { key: 'item', head: t('columns.item') },
              { key: 'why', head: t('columns.why') },
              { key: 'suggested', head: t('columns.suggested'), n: true },
              ...(owner ? [{ key: 'estimate', head: t('columns.estimate'), n: true }] : []),
            ]}
            rows={g.rows.map((r) => ({
              key: r.id,
              name: r.kind === 'cloth' ? <ClothName cloth={r} locale={locale} /> : nameOf(r, locale),
              cells: [
                why(r),
                r.count === null ? '—' : [countText(t, r.count, r.unit), r.pack ? t('need.each', { content: contentText(t, r.pack, r.kind, r.counted, locale) ?? '' }) : null].filter(Boolean).join(' · '),
                ...(owner ? [r.estimate === null ? '—' : formatMoney(r.estimate, locale)] : []),
              ],
            }))}
          />
          {owner && g.estimate !== null ? <p className="m-0 text-end font-semibold">{t(g.vat ? 'need.estimateVat' : 'need.estimate', { amount: formatMoney(g.estimate, locale) })}</p> : null}
        </Card>
      ))}
    </>
  );
}
