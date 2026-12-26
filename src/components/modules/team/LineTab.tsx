import { getTranslations } from 'next-intl/server';
import { Card } from '@/components/ui/Card';
import { Chip } from '@/components/ui/Chip';
import { Note } from '@/components/ui/Note';
import { Rows } from '@/components/ui/Rows';
import { isolate } from '@/i18n/text';
import type { LineBoard } from '@/server/modules/team/line';
import { monthText, Who, type TabProps } from './text';

/** How many pieces a day each stage of the workshop can do, the one that holds the others back, and what each worker did this month. */
export async function LineTab({ board, locale, t }: TabProps & { board: LineBoard }) {
  const [stages, roles] = await Promise.all([getTranslations('orders.stages'), getTranslations('roles')]);
  if (!board.workers.length) return <Card><p className="m-0 text-muted">{t('line.none')}</p></Card>;
  const most = Math.max(1, ...board.stages.map((s) => s.capacity ?? 0)), neck = board.stages.find((s) => s.stage === board.neck);
  return (
    <>
      <Card title={t('line.title')} titleId="line">
        <ol className="m-0 flex list-none flex-col gap-3 p-0">
          {board.stages.map((s) => (
            <li key={s.stage} className="grid grid-cols-[minmax(84px,150px)_minmax(0,1fr)] items-center gap-x-4 gap-y-1">
              <span className="font-semibold">{stages(s.stage)}</span>
              <span className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
                <span aria-hidden className="h-2.5 min-w-1 rounded-full" style={{ inlineSize: `${((s.capacity ?? 0) / most) * 55}%`, background: s.stage === board.neck ? 'var(--late)' : 'var(--ink)' }} />
                <span className="[font-variant-numeric:tabular-nums]">{s.capacity === null ? <span className="text-muted">{t('line.unknown')}</span> : t('line.stage', { count: s.capacity })}</span>
                {s.stage === board.neck ? <Chip tone="late">{t('line.neck')}</Chip> : null}
              </span>
            </li>
          ))}
        </ol>
        {neck?.capacity ? <Note>{t('line.neckWhat', { stage: isolate(stages(neck.stage)), pieces: t('pieces', { count: neck.capacity }) })}</Note> : null}
        <p className="m-0 text-[12.5px] text-muted">{t('line.capacity')}</p>
      </Card>
      <section className="flex flex-col gap-2.5" aria-labelledby="line-workers">
        <h2 id="line-workers" className="m-0 text-[15px] font-bold">{t('line.workers', { month: monthText(board.month, locale) })}</h2>
        <Rows
          label={t('line.workers', { month: monthText(board.month, locale) })}
          columns={[
            { key: 'person', head: t('columns.person') }, { key: 'pieces', head: t('columns.pieces'), n: true }, { key: 'days', head: t('columns.worked'), n: true }, { key: 'perDay', head: t('columns.perDay'), n: true },
            { key: 'can', head: t('columns.can'), n: true }, { key: 'back', head: t('columns.sentBack'), n: true },
          ]}
          rows={board.workers.map((w) => {
            const perDay = w.days ? String(Math.round((w.pieces / w.days) * 10) / 10) : '—';
            return {
              key: w.id, name: <Who person={w} locale={locale} role={roles(w.role)} />,
              cells: [String(w.pieces), String(w.days), perDay, w.capacity === null ? '—' : String(w.capacity), w.pieces || w.sentBack ? `${w.sentBack}` : '—'],
              brief: (
                <div className="flex items-start justify-between gap-3">
                  <Who person={w} locale={locale} role={roles(w.role)} />
                  <span className="text-end">
                    <b>{t('pieces', { count: w.pieces })}</b>
                    <small className="block text-[12.5px] text-muted">{t('columns.perDay')} {perDay}{w.sentBack ? ` · ${t('columns.sentBack')} ${w.sentBack}` : ''}</small>
                  </span>
                </div>
              ),
            };
          })}
        />
      </section>
      <Card title={t('line.quality')} titleId="quality"><p className="m-0 text-muted">{t('line.qualityWhat')}</p></Card>
    </>
  );
}
