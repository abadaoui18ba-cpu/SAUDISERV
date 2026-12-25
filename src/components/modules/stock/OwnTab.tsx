import Link from 'next/link';
import { ButtonLink } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Chip } from '@/components/ui/Chip';
import { Note } from '@/components/ui/Note';
import { Rows } from '@/components/ui/Rows';
import { orderNumber } from '@/domain/order';
import { formatDate, formatMetres } from '@/i18n/format';
import { ownCloths, type OwnCloth } from '@/server/modules/stock/order-cloth';
import type { Viewer } from '@/server/permissions';
import type { StockT, TabProps } from './text';

/** The cloths customers brought, and what went back to them. */
export async function OwnTab({ viewer, locale, t }: TabProps & { viewer: Viewer }) {
  const cloths = await ownCloths(viewer);
  return (
    <>
      <Note tone="info">
        <b>{t('own.how')}</b>
        <span className="block font-normal">{t('own.howBody')}</span>
      </Note>
      {cloths.length ? (
        <Rows
          label={t('own.title')}
          columns={[
            { key: 'order', head: t('columns.order') },
            { key: 'customer', head: t('columns.customer') },
            { key: 'cloth', head: t('columns.cloth') },
            { key: 'metres', head: t('columns.metres'), n: true },
            { key: 'received', head: t('columns.received') },
            { key: 'state', head: t('columns.state') },
          ]}
          rows={cloths.map((c) => ({
            key: c.itemId,
            name: (
              <Link href={`/stock/orders/${c.number}`} prefetch={false} className="font-bold text-info underline underline-offset-[3px] [font-variant-numeric:tabular-nums]">
                <bdi dir="ltr">{orderNumber(c.number)}</bdi>
              </Link>
            ),
            cells: [<bdi key="who">{c.who}</bdi>, <bdi key="what" className="[overflow-wrap:anywhere]">{c.what}</bdi>, formatMetres(c.cm, locale), formatDate(c.at, locale)],
            chip: <State cloth={c} locale={locale} t={t} />,
            action:
              (c.cut || c.cancelled) && !c.backAt ? (
                <ButtonLink href={`/stock/orders/${c.number}`} size="sm" aria-label={`${t('own.give')}: ${orderNumber(c.number)}`}>
                  {t('own.give')}
                </ButtonLink>
              ) : null,
          }))}
        />
      ) : (
        <Card>
          <p className="m-0 text-muted">{t('own.none')}</p>
        </Card>
      )}
    </>
  );
}

function State({ cloth: c, locale, t }: { cloth: OwnCloth; locale: string; t: StockT }) {
  if (c.backAt) return <Chip>{t('own.back', { cm: c.backCm ? 'some' : 'none', metres: formatMetres(c.backCm ?? 0, locale) })}</Chip>;
  const rest = c.takesCm === null ? 0 : c.cm - c.takesCm;
  return (
    <span className="flex flex-col items-start gap-1">
      <Chip tone={c.cancelled ? 'late' : c.cut ? 'good' : 'info'}>{t(c.cancelled ? 'own.cancelled' : c.cut ? 'own.cut' : 'own.kept')}</Chip>
      {c.cut && !c.cancelled && rest > 0 ? <small className="text-[12.5px] text-muted">{t('own.likely', { metres: formatMetres(rest, locale) })}</small> : null}
    </span>
  );
}
