import Link from 'next/link';
import { ClothName } from '@/components/studio/Swatch';
import { buttonClass, ButtonLink } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Kpi, KpiList } from '@/components/ui/Kpi';
import { Note } from '@/components/ui/Note';
import { Rows } from '@/components/ui/Rows';
import { seesCosts } from '@/domain/modules/stock/access';
import { formatMetres, formatMoney } from '@/i18n/format';
import { isolate, localName } from '@/i18n/text';
import { offcuts } from '@/server/modules/stock/history';
import type { Viewer } from '@/server/permissions';
import { listOf, type TabProps } from './text';

const percent = (part: number, whole: number) => `${new Intl.NumberFormat('en-US', { maximumFractionDigits: 1 }).format((part / whole) * 100)}%`;

/** The rolls too short for a thobe, what each is still good for, and what was thrown away lately. */
export async function OffcutsTab({ viewer, locale, t }: TabProps & { viewer: Viewer }) {
  const { rows, wastedCm, cutCm, measured } = await offcuts(viewer);
  const m = (cm: number) => formatMetres(cm, locale);
  const costs = seesCosts(viewer.role);
  const worth = rows.reduce((sum, r) => sum + (r.worth ?? 0), 0);
  const pieces = t('offcuts.pieces', { count: rows.length });
  const gone = wastedCm + cutCm;
  return (
    <>
      <KpiList label={t('tabs.offcuts')}>
        <Kpi label={t('offcuts.short')} value={m(rows.reduce((sum, r) => sum + r.cm, 0))} sub={costs && worth ? t('offcuts.piecesWorth', { pieces, worth: formatMoney(worth, locale) }) : pieces} />
        <Kpi label={t('offcuts.useful')} value={rows.filter((r) => r.goodFor.length).length} sub={t('offcuts.usefulSub')} />
        <Kpi label={t('offcuts.wasted')} value={m(wastedCm)} sub={gone ? t('offcuts.wastedOf', { percent: isolate(percent(wastedCm, gone)) }) : t('offcuts.wastedNone')} />
      </KpiList>
      {!measured ? (
        <Note tone="late">
          <Link href="/stock/needs" className="text-inherit underline underline-offset-[3px]">
            {t('offcuts.unmeasured')}
          </Link>
        </Note>
      ) : rows.length ? (
        <Rows
          label={t('offcuts.title')}
          columns={[
            { key: 'cloth', head: t('columns.cloth') },
            { key: 'roll', head: t('columns.roll') },
            { key: 'left', head: t('columns.left'), n: true },
            { key: 'good', head: t('columns.goodFor') },
            ...(costs ? [{ key: 'worth', head: t('columns.worth'), n: true }] : []),
          ]}
          rows={rows.map((r) => ({
            key: String(r.number),
            name: <ClothName cloth={r} locale={locale} />,
            cells: [
              <span key="roll" className="flex flex-col">
                <Link href={`/stock/rolls/${r.number}`} prefetch={false} className="font-semibold text-info underline underline-offset-[3px]">
                  {t('roll', { number: r.number })}
                </Link>
                {r.lot ? <small className="text-[12.5px] text-muted">{t('lot', { lot: isolate(r.lot) })}</small> : null}
              </span>,
              m(r.cm),
              r.goodFor.length ? listOf(r.goodFor.map((g) => localName(locale, g.nameAr, g.nameEn)), locale) : <span key="none" className="text-muted">{t('offcuts.nothing')}</span>,
              ...(costs ? [r.worth === null ? '—' : formatMoney(r.worth, locale)] : []),
            ],
            action: (
              <span className="inline-flex flex-wrap gap-2">
                {/* A plain link: the label is made when it is opened. */}
                <a href={`/stock/labels?rolls=${r.number}`} target="_blank" rel="noopener" className={buttonClass('secondary', 'sm')} aria-label={`${t('cloth.label')}: ${t('roll', { number: r.number })}`}>
                  {t('cloth.label')}
                </a>
                <ButtonLink href={`/stock/rolls/${r.number}#off`} size="sm" aria-label={`${t('offcuts.writeOff')}: ${t('roll', { number: r.number })}`}>
                  {t('offcuts.writeOff')}
                </ButtonLink>
              </span>
            ),
          }))}
        />
      ) : (
        <Card>
          <p className="m-0 text-muted">{t('offcuts.none')}</p>
        </Card>
      )}
    </>
  );
}
