import type { Metadata } from 'next';
import { getLocale, getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Cover } from '@/components/modules/stock/ClothTab';
import { ComingList } from '@/components/modules/stock/Coming';
import { RollStrip } from '@/components/modules/stock/RollStrip';
import { ClothChip, listOf, lookText } from '@/components/modules/stock/text';
import { relDay } from '@/components/orders/text';
import { Swatch } from '@/components/studio/Swatch';
import { BackLink } from '@/components/ui/BackLink';
import { buttonClass, ButtonLink } from '@/components/ui/Button';
import { Card, DefinitionList } from '@/components/ui/Card';
import { Chip } from '@/components/ui/Chip';
import { Icon } from '@/components/ui/Icon';
import { Kpi, KpiList } from '@/components/ui/Kpi';
import { Note } from '@/components/ui/Note';
import { PageHeader } from '@/components/ui/PageHeader';
import { riyadhDay } from '@/domain/calendar';
import { opensModule } from '@/domain/modules';
import { choosesCloth, keepsStock, seesCosts } from '@/domain/modules/stock/access';
import { ROLLS_AT_ONCE } from '@/domain/modules/stock/cloth';
import { orderNumber } from '@/domain/order';
import { formatDate, formatMetres, formatMoney } from '@/i18n/format';
import { isolate, localName } from '@/i18n/text';
import { openModules } from '@/server/modules/gate';
import { clothPage } from '@/server/modules/stock/cloths';
import { requireModule } from '@/server/viewer';

type Search = Partial<Record<'done' | 'in' | 'difference' | 'counted' | 'rolls', string | string[]>>;

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('stock'))('tabs.cloth') };
}

const figure = (value: unknown): number | null => (typeof value === 'string' && /^-?\d{1,7}$/.test(value) ? Number(value) : null);

/** A cloth: its rolls, what is held of it and for whom, and how long it lasts. */
export default async function ClothPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Search> }) {
  const viewer = await requireModule('stock');
  if (!choosesCloth(viewer.role)) notFound();
  const { id } = await params;
  const [c, search, locale, t, to, tc, sections] = await Promise.all([clothPage(viewer, id), searchParams, getLocale(), getTranslations('stock'), getTranslations('orders'), getTranslations('catalog'), openModules(viewer)]);
  if (!c) notFound();
  const keeps = keepsStock(viewer.role);
  const today = riyadhDay(new Date());
  const m = (cm: number) => formatMetres(cm, locale);
  const labels = (numbers: number[]) => `/stock/labels?rolls=${numbers.join(',')}`;
  // Only rolls that are on this cloth: the address is typed by anyone.
  const cameIn = typeof search.in === 'string' ? c.rollRows.map((r) => r.number).filter((n) => (search.in as string).split(',').includes(String(n))) : [];
  const [difference, counted, rolls] = [figure(search.difference), figure(search.counted), figure(search.rolls)];
  return (
    <>
      <BackLink href="/stock?tab=cloth" label={t('tabs.cloth')} />
      <PageHeader
        title={localName(locale, c.nameAr, c.nameEn)}
        subtitle={[c.origin, c.supplier].filter(Boolean).join(' · ')}
        actions={
          keeps ? (
            <div className="flex flex-wrap gap-2">
              <ButtonLink href={`/stock/cloth/${c.id}/edit`} variant="quiet">
                <Icon name="edit" />
                {t('cloth.edit')}
              </ButtonLink>
              {c.counts ? <ButtonLink href={`/stock/count/${c.id}`}>{t('cloth.count')}</ButtonLink> : null}
              {/* Who sees what cloth costs is who buys it. */}
              {seesCosts(viewer.role) && sections.includes('buy') ? (
                <ButtonLink href={`/purchasing/orders/new?cloth=${c.id}`} prefetch={false}>
                  <Icon name="buy" />
                  {t('coming.order')}
                </ButtonLink>
              ) : null}
              <ButtonLink href={`/stock/rolls/new?cloth=${c.id}`} variant="primary">
                <Icon name="truck" />
                {t('cloth.takeIn')}
              </ButtonLink>
            </div>
          ) : null
        }
      />
      {cameIn.length ? (
        <Note tone="good" icon="check">
          <span role="status">{t('cloth.came', { count: cameIn.length, numbers: isolate(listOf(cameIn, locale)) })}</span>{' '}
          {/* A plain link: the labels are made when it is opened. */}
          <a href={labels(cameIn)} target="_blank" rel="noopener" className="text-inherit underline underline-offset-[3px]">
            {t('cloth.printLabels')}
          </a>
        </Note>
      ) : null}
      {search.done === 'added' || search.done === 'saved' ? (
        <Note tone="good" icon="check">
          <span role="status">{t(`cloth.${search.done}`)}</span>
        </Note>
      ) : null}
      {search.done === 'counted' && difference !== null ? (
        <Note tone={difference ? 'late' : 'good'} icon="check">
          <span role="status">{t('cloth.counted', { same: difference ? 'no' : 'yes', difference: isolate(m(difference)) })}</span>
          {counted !== null && rolls !== null && counted < rolls ? <span className="block font-normal">{t('cloth.countedPart', { counted, rolls })}</span> : null}
        </Note>
      ) : null}
      <p className="m-0 flex flex-wrap items-center gap-2">
        <Swatch studio={c.studio} large />
        <ClothChip cloth={c} t={t} />
        <span className="text-muted">{c.studio ? t('cloth.studio', { look: lookText(tc, c.studio) }) : t('cloth.noStudio')}</span>
      </p>
      <KpiList label={t('cloth.figures')}>
        <Kpi label={t('columns.inShop')} value={m(c.leftCm)} sub={c.costs?.worth ? t('cloth.worth', { rolls: t('rolls', { count: c.rolls }), worth: formatMoney(c.costs.worth, locale) }) : t('rolls', { count: c.rolls })} />
        <Kpi label={t('columns.held')} value={m(c.heldCm)} sub={t('orders', { count: c.orders.length })} />
        <Kpi label={t('columns.free')} value={m(c.freeCm)} sub={<Cover cloth={c} locale={locale} t={t} />} tone={c.state === 'short' ? 'bad' : c.low ? 'late' : undefined} />
        <Kpi label={t('cloth.makes')} value={c.makes === null ? '—' : t('thobes', { count: c.makes })} sub={c.inOneLot === null ? t('cloth.makesUnsaid') : c.lots > 1 ? t('cloth.inOneLot', { thobes: t('thobes', { count: c.inOneLot }) }) : t('cloth.makesHow')} />
      </KpiList>
      {c.lots > 1 ? (
        <Note tone="info">
          <b>{t('cloth.lotsTitle', { count: c.lots })}</b>
          <span className="block font-normal">{t('cloth.lotsBody')}</span>
        </Note>
      ) : null}
      <div className="grid items-start gap-4 wide:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <Card
          title={t('cloth.rollsTitle')}
          actions={
            keeps && c.rollRows.length ? (
              <a href={labels(c.rollRows.map((r) => r.number).slice(-ROLLS_AT_ONCE))} target="_blank" rel="noopener" className={buttonClass('quiet', 'sm')}>
                <Icon name="print" size={16} />
                {t('cloth.printLabels')}
              </a>
            ) : null
          }
        >
          {c.rollRows.length ? (
            <ul className="m-0 flex list-none flex-col p-0">
              {c.rollRows.map((r) => (
                <RollStrip key={r.number} roll={r} studio={c.studio} locale={locale} t={t} />
              ))}
            </ul>
          ) : (
            <p className="m-0 text-muted">{t('cloth.noRolls')}</p>
          )}
        </Card>
        <div className="flex min-w-0 flex-col gap-4">
          {c.coming.length ? (
            <Card title={t('coming.title')}>
              <ComingList coming={c.coming} text={(x) => [t('rolls', { count: x.count }), x.quantity === null ? null : m(x.quantity)].filter(Boolean).join(' · ')} opens={opensModule(viewer.role, 'buy')} today={today} locale={locale} t={t} to={to} />
            </Card>
          ) : null}
          <Card title={t('cloth.heldFor')}>
            {c.orders.length ? (
              <ul className="m-0 flex list-none flex-col p-0">
                {c.orders.map((o) => (
                  <li key={o.itemId} className="flex items-start justify-between gap-3 border-b border-line py-2.5 first:pt-0 last:border-b-0 last:pb-0">
                    <span className="min-w-0">
                      <Link href={`/stock/orders/${o.number}`} prefetch={false} className="font-bold text-info underline underline-offset-[3px] [font-variant-numeric:tabular-nums]">
                        <bdi dir="ltr">{orderNumber(o.number)}</bdi>
                      </Link>{' '}
                      · <bdi>{o.who}</bdi>
                      <span className="block text-[12.5px] text-muted">
                        {[to('item', { quantity: o.quantity, name: localName(locale, o.nameAr, o.nameEn) }), o.cm === null ? null : m(o.cm), t('cut.due', { day: relDay(to, o.promisedOn, today, locale) })].filter(Boolean).join(' · ')}
                      </span>
                    </span>
                    {o.plan?.missing ? <Chip tone="bad">{t('cut.missing', { count: o.plan.missing })}</Chip> : null}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="m-0 text-muted">{t('cloth.heldForNone')}</p>
            )}
          </Card>
          <Card title={t('cloth.details')}>
            <DefinitionList
              items={[
                ...(c.minCm ? [{ key: 'min', term: t('columns.minimum'), value: m(c.minCm) }] : []),
                ...(c.rollCm ? [{ key: 'roll', term: t('cloth.usualRoll'), value: m(c.rollCm) }] : []),
                { key: 'count', term: t('cloth.lastCount'), value: c.countedAt ? formatDate(c.countedAt, locale) : t('never') },
                ...(c.costs?.unpriced ? [{ key: 'unpriced', term: t('rollPage.price'), value: t('cloth.unpriced', { count: c.costs.unpriced }) }] : []),
              ]}
            />
          </Card>
        </div>
      </div>
    </>
  );
}
