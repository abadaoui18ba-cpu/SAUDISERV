import type { getTranslations } from 'next-intl/server';
import { Tape } from '@/components/orders/Tape';
import { Avatar } from '@/components/ui/Avatar';
import { Card } from '@/components/ui/Card';
import type { LoadLevel } from '@/domain/production';
import { localName } from '@/i18n/text';
import type { WorkerLoad } from '@/server/production';

type T = Awaited<ReturnType<typeof getTranslations<'production'>>>;
type RolesT = Awaited<ReturnType<typeof getTranslations<'roles'>>>;

const TONE: Record<LoadLevel, 'bad' | 'late' | undefined> = { over: 'bad', full: 'late', ok: undefined };

/**
 * Each workshop worker's pieces at their stage now against their daily capacity (the prototype's
 * "Workload now against daily capacity"): red over it, amber from 85 percent.
 */
export function LoadCard({ load, locale, t, tr }: { load: WorkerLoad[]; locale: string; t: T; tr: RolesT }) {
  return (
    <Card title={t('load.title')} titleId="load">
      <p className="m-0 -mt-1.5 text-[12.5px] text-muted">{t('load.lead')}</p>
      {load.length ? (
        <ul aria-labelledby="load" className="m-0 flex list-none flex-col gap-2.5 p-0">
          {load.map((w) => {
            const name = localName(locale, w.nameAr, w.nameEn);
            const value = w.capacity ? t('load.value', { pieces: w.pieces, capacity: w.capacity }) : String(w.pieces);
            return (
              <li key={`${w.stage}:${w.id}`} className="grid grid-cols-[minmax(0,1fr)_4.5rem] items-center gap-x-2.5 gap-y-1 wide:grid-cols-[minmax(110px,1.2fr)_2fr_4.5rem] wide:gap-y-0.5">
                <span className="col-span-2 flex min-w-0 items-center gap-2 wide:col-span-1">
                  <Avatar name={name} />
                  <span className="min-w-0">
                    <b className="block truncate font-semibold">
                      <bdi>{name}</bdi>
                    </b>
                    <small className="block truncate text-xs text-muted">{tr(w.role)}</small>
                  </span>
                </span>
                {w.capacity && w.level ? (
                  <Tape value={w.pieces / w.capacity} min={0} tone={TONE[w.level]} label={`${value}, ${t(`load.level.${w.level}`)}`} />
                ) : (
                  <span className="text-xs text-muted">{t('load.noCapacity', { pieces: w.pieces })}</span>
                )}
                <span className="text-end font-semibold whitespace-nowrap [font-variant-numeric:tabular-nums]">
                  <bdi dir="ltr">{value}</bdi>
                </span>
                {w.level && w.level !== 'ok' ? (
                  <small className={`col-span-2 text-[11.5px] wide:col-start-2 font-semibold ${w.level === 'over' ? 'text-bad' : 'text-late'}`}>
                    {t(`load.level.${w.level}`)}
                    {w.level === 'over' ? <span className="font-normal text-muted"> · {t('load.days', { count: w.days })}</span> : null}
                  </small>
                ) : null}
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="m-0 text-muted">{t('load.none')}</p>
      )}
    </Card>
  );
}
