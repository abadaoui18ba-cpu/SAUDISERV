import { Tape } from '@/components/orders/Tape';
import Link from 'next/link';
import { ClothName } from '@/components/studio/Swatch';
import { Card } from '@/components/ui/Card';
import { Chip } from '@/components/ui/Chip';
import { Kpi, KpiList } from '@/components/ui/Kpi';
import { Note } from '@/components/ui/Note';
import { Rows } from '@/components/ui/Rows';
import type { Pace } from '@/domain/modules/stock/pace';
import { formatMetres, formatMoney } from '@/i18n/format';
import { isolate, localName } from '@/i18n/text';
import { paceList } from '@/server/modules/stock/history';
import type { Viewer } from '@/server/permissions';
import { clothNames, type TabProps } from './text';

const TONE = { new: 'info', fast: 'good', usual: 'idle', slow: 'late', still: 'bad' } as const satisfies Record<Pace, string>;
const percent = (share: number) => `${Math.round(share * 100)}%`;

/** Which cloths go fast and which stand still, from the shop's own cuts. */
export async function PaceTab({ viewer, locale, t }: TabProps & { viewer: Viewer }) {
  const { rows, days } = await paceList(viewer);
  const m = (cm: number) => formatMetres(cm, locale);
  if (!rows.length) {
    return (
      <Card>
        <p className="m-0 text-muted">{t('pace.none')}</p>
      </Card>
    );
  }
  const still = rows.filter((r) => r.pace === 'still').sort((a, b) => b.worth - a.worth);
  const top = rows.filter((r) => r.cutCm).slice(0, 3);
  const most = Math.max(1, ...rows.map((r) => r.cutCm));
  // Whole weeks, one at least: "in the last 8 weeks".
  const weeks = Math.max(1, Math.round(days / 7));
  return (
    <>
      <KpiList label={t('tabs.pace')}>
        {top.length ? <Kpi label={t('pace.top', { count: top.length })} value={percent(top.reduce((sum, r) => sum + r.share, 0))} sub={t('pace.topSub', { count: weeks })} /> : null}
        <Kpi label={t('pace.still')} value={formatMoney(still.reduce((sum, r) => sum + r.worth, 0), locale)} tone={still.length ? 'late' : 'good'} sub={still.length ? clothNames(still, locale) : t('pace.stillNone')} />
      </KpiList>
      {still.slice(0, 3).map((r) => (
        <Note key={r.id} tone="late">
          <b>{t('pace.stillTitle', { cloth: isolate(localName(locale, r.nameAr, r.nameEn)), since: t('pace.since', { count: r.idleDays }) })}</b>
          <span className="block font-normal">{r.worth ? t('pace.stillBody', { metres: isolate(m(r.leftCm)), worth: isolate(formatMoney(r.worth, locale)) }) : t('pace.stillBodyPlain', { metres: isolate(m(r.leftCm)) })}</span>
        </Note>
      ))}
      <div className="flex flex-col gap-2">
        <h2 className="m-0 text-[15px] font-bold">{t('pace.title')}</h2>
        <p className="m-0 text-muted">{t('pace.lead', { count: weeks })}</p>
      </div>
      <Rows
        label={t('pace.title')}
        columns={[
          { key: 'cloth', head: t('columns.cloth') },
          { key: 'cut', head: t('columns.cutLately') },
          { key: 'left', head: t('columns.inShop'), n: true },
          { key: 'cover', head: t('columns.cover') },
          { key: 'last', head: t('columns.lastCut') },
          { key: 'pace', head: t('columns.pace') },
        ]}
        rows={rows.map((r) => ({
          key: r.id,
          name: (
            <Link href={`/stock/cloth/${r.id}`} prefetch={false} className="text-inherit underline decoration-line underline-offset-[3px] hover:decoration-ink">
              <ClothName cloth={r} locale={locale} />
            </Link>
          ),
          cells: [
            <span key="cut" className="flex min-w-[110px] flex-col gap-1">
              <Tape value={r.cutCm / most} min={0} label={percent(r.share)} />
              <small className="text-[12.5px] text-muted">{m(r.cutCm)}</small>
            </span>,
            m(r.leftCm),
            r.weeks === null ? '—' : t('cloth.cover', { weeks: t('weeks', { count: r.weeks }) }),
            r.lastCut ? t('days', { count: r.idleDays }) : t('pace.neverCut'),
          ],
          chip: <Chip tone={TONE[r.pace]}>{t('pace.kinds', { pace: r.pace })}</Chip>,
        }))}
      />
    </>
  );
}
