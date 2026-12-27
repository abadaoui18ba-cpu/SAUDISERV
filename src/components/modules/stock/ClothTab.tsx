import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { Tape } from '@/components/orders/Tape';
import { relDay } from '@/components/orders/text';
import { ClothName } from '@/components/studio/Swatch';
import { ButtonLink } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Icon } from '@/components/ui/Icon';
import { Kpi, KpiList } from '@/components/ui/Kpi';
import { Note } from '@/components/ui/Note';
import { Rows } from '@/components/ui/Rows';
import { riyadhDay } from '@/domain/calendar';
import { keepsStock } from '@/domain/modules/stock/access';
import { orderNumber } from '@/domain/order';
import { formatMetres, formatMoney } from '@/i18n/format';
import { isolate, localName } from '@/i18n/text';
import type { ClothList, ClothRow } from '@/server/modules/stock/cloths';
import { clothList } from '@/server/modules/stock/cloths';
import type { Viewer } from '@/server/permissions';
import { comingText } from './Coming';
import { ClothChip, clothNames, type StockT, type TabProps } from './text';

const SHOWN_SHORT = 3;
/** Past this the pace of a few weeks says too little. */
const WEEKS_MAX = 20;

/** The cloths, what is in the shop and what is free of it, with what is short said first. */
export async function ClothTab({ viewer, locale, t }: TabProps & { viewer: Viewer }) {
  const [data, to] = await Promise.all([clothList(viewer), getTranslations('orders')]);
  const today = riyadhDay(new Date());
  const keeps = keepsStock(viewer.role);
  const low = data.cloths.filter((c) => c.low);
  const ready = data.measured && data.cloths.length > 0 && data.rolls > 0;
  const m = (cm: number) => formatMetres(cm, locale);
  const rolls = t('rolls', { count: data.rolls });
  return (
    <>
      {ready ? null : keeps ? <Start data={data} t={t} /> : <Note tone="info">{t('start.wait')}</Note>}
      {data.cloths.length ? (
        <KpiList label={t('cloth.figures')}>
          <Kpi label={t('cloth.inShop')} value={m(data.leftCm)} sub={data.worth ? [t('cloth.worth', { rolls, worth: formatMoney(data.worth.halalas, locale) }), data.worth.unpriced ? t('cloth.unpriced', { count: data.worth.unpriced }) : null].filter(Boolean).join(' · ') : rolls} />
          <Kpi label={t('cloth.makes')} value={data.makes === null ? '—' : t('thobes', { count: data.makes })} sub={t(data.makes === null ? 'cloth.makesUnsaid' : 'cloth.makesHow')} href={data.makes === null && keeps ? '/stock/needs' : undefined} />
          <Kpi label={t('cloth.held')} value={m(data.heldCm)} sub={t('orders', { count: data.waiting })} href="/stock?tab=cut" />
          <Kpi label={t('cloth.low')} value={low.length} tone={low.length ? 'late' : 'good'} sub={low.length ? clothNames(low, locale) : t('cloth.allEnough')} />
        </KpiList>
      ) : null}
      {data.short.slice(0, SHOWN_SHORT).map((o) => (
        <Note key={o.itemId} tone="bad">
          <b>
            <Link href={`/stock/orders/${o.number}`} className="text-inherit underline underline-offset-[3px]">
              {t('cloth.shortTitle', { cloth: isolate(localName(locale, o.clothAr, o.clothEn)), order: isolate(orderNumber(o.number)) })}
            </Link>
          </b>
          <span className="block font-normal">{t('cloth.shortBody', { metres: isolate(m(o.cm ?? 0)), day: relDay(to, o.promisedOn, today, locale), count: o.plan?.missing ?? 0 })}</span>
        </Note>
      ))}
      {data.short.length > SHOWN_SHORT ? (
        <p className="m-0 font-semibold text-bad">
          {t('cloth.shortMore', { count: data.short.length - SHOWN_SHORT })}{' '}
          <Link href="/stock?tab=cut" className="text-inherit underline underline-offset-[3px]">
            {t('cloth.seeAll')}
          </Link>
        </p>
      ) : null}
      {data.cloths.length ? (
        <Rows
          label={t('cloth.list')}
          columns={[
            { key: 'cloth', head: t('columns.cloth') },
            { key: 'rolls', head: t('columns.rolls'), n: true },
            { key: 'inShop', head: t('columns.inShop'), n: true },
            { key: 'held', head: t('columns.held'), n: true },
            { key: 'free', head: t('columns.free'), n: true },
            { key: 'makes', head: t('columns.makes'), n: true },
            { key: 'cover', head: t('columns.cover') },
            { key: 'state', head: t('columns.state') },
          ]}
          rows={data.cloths.map((c) => ({
            key: c.id,
            name: (
              <Link href={`/stock/cloth/${c.id}`} prefetch={false} className="text-inherit underline decoration-line underline-offset-[3px] hover:decoration-ink">
                <ClothName cloth={c} locale={locale} sub={[c.origin, c.supplier].filter(Boolean).join(' · ')} />
              </Link>
            ),
            cells: [
              c.rolls, m(c.leftCm), m(c.heldCm),
              <span key="free" className="flex flex-col">
                <b>{m(c.freeCm)}</b>
                {c.coming.length ? <small className="text-[12.5px] text-muted">{t('coming.amount', { amount: isolate(comingText(c.coming, m, (count) => t('rolls', { count }))) })}</small> : null}
              </span>,
              c.makes === null ? '—' : t('thobes', { count: c.makes }), <Cover key="cover" cloth={c} locale={locale} t={t} />,
            ],
            chip: <ClothChip cloth={c} t={t} />,
          }))}
        />
      ) : null}
    </>
  );
}

/** How long the free cloth lasts at the shop's own pace, and how far it is above its minimum. */
export function Cover({ cloth: c, locale, t }: { cloth: ClothRow; locale: string; t: StockT }) {
  return (
    <span className="flex min-w-[110px] flex-col gap-1">
      {c.minCm ? <Tape value={c.freeCm / (c.minCm * 2)} min={0} tone={c.state === 'enough' ? undefined : c.state === 'short' ? 'bad' : 'late'} label={t('cloth.tape', { min: formatMetres(c.minCm, locale) })} /> : null}
      <small className="text-[12.5px] text-muted">{c.weeks === null ? (c.minCm ? t('cloth.minimum', { min: formatMetres(c.minCm, locale) }) : '—') : c.weeks > WEEKS_MAX ? t('cloth.coverLong') : t('cloth.cover', { weeks: t('weeks', { count: c.weeks }) })}</small>
    </span>
  );
}

/** What a shop does first: the metres, the cloths, the rolls. Each step says when it is done. */
function Start({ data, t }: { data: ClothList; t: StockT }) {
  const steps = [
    { key: 'needs', href: '/stock/needs', done: data.measured },
    { key: 'cloths', href: '/stock/new', done: data.cloths.length > 0 },
    { key: 'rolls', href: '/stock/rolls/new', done: data.rolls > 0 },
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
            ) : (
              <ButtonLink href={s.href} variant={s === next ? 'primary' : 'secondary'} size={s === next ? 'md' : 'sm'}>
                {t(s.key === 'needs' ? 'cut.typeNeeds' : s.key === 'cloths' ? 'cloth.new' : 'cloth.takeIn')}
              </ButtonLink>
            )}
          </li>
        ))}
      </ol>
    </Card>
  );
}
