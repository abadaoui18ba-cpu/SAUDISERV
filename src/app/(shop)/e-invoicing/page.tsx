import type { Metadata } from 'next';
import { getLocale, getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { kindText, reasonText, StateChip, UnitChip, type EinvT } from '@/components/modules/einv/text';
import { CustomerName } from '@/components/orders/CustomerName';
import { ButtonLink } from '@/components/ui/Button';
import { Card, CardTable } from '@/components/ui/Card';
import { Kpi, KpiList } from '@/components/ui/Kpi';
import { Note } from '@/components/ui/Note';
import { PageHeader } from '@/components/ui/PageHeader';
import { SegLinks } from '@/components/ui/SegLinks';
import { canOpen } from '@/domain/roles';
import { formatDate, formatDateTime, formatMoney } from '@/i18n/format';
import { isolate, localName } from '@/i18n/text';
import { einvList, einvOverview, EINV_FILTERS, type EinvOverview, type EinvRow } from '@/server/modules/einv/documents';
import { requireModule, type Viewer } from '@/server/viewer';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('einv'))('title') };
}

const TABS = ['now', 'list', 'showrooms', 'rules'] as const;
type Search = Record<'tab' | 'show' | 'page', string | string[] | undefined>;

/** E-invoicing: where the invoices stand with ZATCA, the list, the showrooms' connections, and the rules in the shop's words. */
export default async function EinvPage({ searchParams }: { searchParams: Promise<Partial<Search>> }) {
  const viewer = await requireModule('einv');
  if (!canOpen(viewer.role, 'finance')) notFound();
  const [search, locale, t] = await Promise.all([searchParams, getLocale(), getTranslations('einv')]);
  const tab = TABS.find((x) => x === search.tab) ?? 'now';
  return (
    <>
      <PageHeader title={t('title')} subtitle={t('lead')} />
      <SegLinks label={t('tabs.label')} items={TABS.map((x) => ({ key: x, href: x === 'now' ? '/e-invoicing' : `/e-invoicing?tab=${x}`, current: x === tab, label: t(`tabs.${x}`) }))} />
      {tab === 'now' ? <Now data={await einvOverview(viewer)} locale={locale} t={t} /> : null}
      {tab === 'list' ? <List viewer={viewer} search={search} locale={locale} t={t} /> : null}
      {tab === 'showrooms' ? <Showrooms data={await einvOverview(viewer)} locale={locale} t={t} /> : null}
      {tab === 'rules' ? <Rules t={t} /> : null}
    </>
  );
}

function Now({ data, locale, t }: { data: EinvOverview; locale: string; t: EinvT }) {
  const { counts, waitingSince } = data;
  const unconnected = data.units.filter((u) => u.state === 'notConnected').length;
  const needs = counts.held + counts.refused;
  return (
    <>
      {unconnected ? (
        <Note tone="late">
          <b>{t('now.unconnected', { count: unconnected })}</b>. {t('now.unconnectedBody')}{' '}
          <Link href="/e-invoicing?tab=showrooms" className="text-inherit underline underline-offset-[3px]">
            {t('now.connect')}
          </Link>
        </Note>
      ) : null}
      {data.late ? <Note tone="late">{t('now.late')}</Note> : null}
      <KpiList label={t('now.figures')}>
        <Kpi label={t('now.accepted')} value={counts.accepted} sub={t('now.acceptedSub')} tone="good" />
        <Kpi label={t('now.needs')} value={needs} sub={t('now.needsSub')} tone={needs ? 'bad' : 'good'} href="/e-invoicing?tab=list&show=needs" />
        <Kpi
          label={t('now.waiting')}
          value={counts.waiting}
          sub={waitingSince ? t('now.waitingSub', { date: formatDateTime(waitingSince, locale) }) : t('now.waitingNone')}
          tone={counts.waiting ? 'late' : undefined}
          href="/e-invoicing?tab=list&show=waiting"
        />
      </KpiList>
      {data.needs.length ? (
        <Card title={t('now.todo')} titleId="einv-todo">
          <ul className="m-0 flex list-none flex-col p-0" aria-labelledby="einv-todo">
            {data.needs.map((row) => {
              const reason = reasonText(row, t);
              return (
                <li key={row.invoiceId} className="flex flex-wrap items-center gap-3 border-b border-line py-2.5 first:pt-0 last:border-b-0 last:pb-0">
                  <span className="flex min-w-0 flex-1 basis-56 flex-col gap-0.5">
                    <b>
                      <bdi dir="ltr">{row.number}</bdi>
                      {reason ? ` · ${reason.title}` : null}
                    </b>
                    <span className="text-muted">
                      <CustomerName name={row.customerName} walkIn={row.walkIn} /> · {formatMoney(row.total, locale)}
                    </span>
                  </span>
                  <ButtonLink href={`/e-invoicing/${row.number}`} size="sm">
                    {t('now.open')}
                  </ButtonLink>
                </li>
              );
            })}
          </ul>
        </Card>
      ) : null}
      <Card
        title={t('now.latest')}
        actions={
          <ButtonLink href="/e-invoicing?tab=list" size="sm">
            {t('now.all')}
          </ButtonLink>
        }
      >
        <Rows rows={data.latest} label={t('now.latest')} locale={locale} t={t} />
      </Card>
    </>
  );
}

const CELL = 'px-4 py-2.5 text-start align-top';

function Rows({ rows, label, locale, t }: { rows: EinvRow[]; label: string; locale: string; t: EinvT }) {
  if (!rows.length) return <p className="m-0 text-muted">{t('list.none')}</p>;
  return (
    <CardTable label={label}>
      <table className="w-full border-collapse">
        <thead className="bg-surface-2 text-xs text-muted">
          <tr>
            {(['invoice', 'state', 'customer', 'issued'] as const).map((h) => (
              <th key={h} scope="col" className={CELL}>
                {t(`list.${h}`)}
              </th>
            ))}
            <th scope="col" className="px-4 py-2.5 text-end">
              {t('list.total')}
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.invoiceId} className="border-t border-line">
              <th scope="row" className={`${CELL} font-normal whitespace-nowrap`}>
                <Link href={`/e-invoicing/${row.number}`} prefetch={false} className="font-bold text-info underline underline-offset-[3px]">
                  <bdi dir="ltr">{row.number}</bdi>
                </Link>
                <small className="block text-muted">{kindText(row, t)}</small>
              </th>
              <td className={CELL}>
                <StateChip state={row.state} t={t} />
              </td>
              <td className={CELL}>
                <CustomerName name={row.customerName} walkIn={row.walkIn} />
                <small className="block text-muted">{localName(locale, row.branch.nameAr, row.branch.nameEn)}</small>
              </td>
              <td className={`${CELL} whitespace-nowrap`}>{formatDateTime(row.issuedAt, locale)}</td>
              <td className="px-4 py-2.5 text-end align-top whitespace-nowrap [font-variant-numeric:tabular-nums]">{formatMoney(row.type === 'credit_note' ? -row.total : row.total, locale)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </CardTable>
  );
}

const PAGES_MAX = 100_000;

async function List({ viewer, search, locale, t }: { viewer: Viewer; search: Partial<Search>; locale: string; t: EinvT }) {
  const filter = EINV_FILTERS.find((f) => f === search.show) ?? 'all';
  const asked = Number(search.page);
  const page = Number.isInteger(asked) && asked > 0 && asked < PAGES_MAX ? asked : 1;
  const { rows, more } = await einvList(viewer, filter, page);
  const href = (f: string, p = 1) => `/e-invoicing?tab=list${f === 'all' ? '' : `&show=${f}`}${p > 1 ? `&page=${p}` : ''}`;
  return (
    <Card title={t('list.title')}>
      <SegLinks label={t('list.label')} items={EINV_FILTERS.map((f) => ({ key: f, href: href(f), current: f === filter, label: t(`list.filters.${f}`) }))} />
      <Rows rows={rows} label={t('list.title')} locale={locale} t={t} />
      {page > 1 || more ? (
        <nav aria-label={t('list.pages')} className={`flex gap-2 ${rows.length ? 'pt-4' : ''}`}>
          {page > 1 ? <ButtonLink href={href(filter, page - 1)}>{t('list.newer')}</ButtonLink> : null}
          {more ? <ButtonLink href={href(filter, page + 1)}>{t('list.older')}</ButtonLink> : null}
        </nav>
      ) : null}
    </Card>
  );
}

function Showrooms({ data, locale, t }: { data: EinvOverview; locale: string; t: EinvT }) {
  return (
    <Card title={t('units.title')} titleId="einv-units">
      <p className="m-0 text-muted">{t('units.lead')}</p>
      {data.units.length ? (
        <ul className="m-0 flex list-none flex-col p-0" aria-labelledby="einv-units">
          {data.units.map((u) => {
            const name = localName(locale, u.nameAr, u.nameEn);
            return (
              <li key={u.branchId} className="flex flex-wrap items-center gap-3 border-t border-line py-3 last:pb-0">
                <span className="flex min-w-0 flex-1 basis-56 flex-col gap-0.5">
                  <span className="flex flex-wrap items-center gap-2">
                    <b>{name}</b>
                    <UnitChip state={u.state} t={t} />
                  </span>
                  {u.unit ? (
                    <span className="text-muted">
                      {t('units.since', { date: formatDate(u.unit.connectedAt, locale), until: formatDate(u.unit.expiresAt, locale) })} · {t('units.stamped', { count: u.unit.counter })}
                    </span>
                  ) : null}
                </span>
                <ButtonLink href={`/e-invoicing/connect/${u.branchId}`} size="sm" variant={u.state === 'connected' ? 'secondary' : 'primary'} aria-label={`${t(u.unit ? 'units.renew' : 'units.connect')}: ${isolate(name)}`}>
                  {t(u.unit ? 'units.renew' : 'units.connect')}
                </ButtonLink>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="m-0">{t('units.none')}</p>
      )}
    </Card>
  );
}

function Rules({ t }: { t: EinvT }) {
  return (
    <Card title={t('rules.title')}>
      <ul className="m-0 flex list-disc flex-col gap-2 ps-5">
        {(['one', 'two', 'three', 'four', 'five'] as const).map((r) => (
          <li key={r}>{t(`rules.${r}`)}</li>
        ))}
      </ul>
    </Card>
  );
}
