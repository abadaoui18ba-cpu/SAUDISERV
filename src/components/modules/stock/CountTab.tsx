import { ClothName } from '@/components/studio/Swatch';
import { ButtonLink } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Chip } from '@/components/ui/Chip';
import { Note } from '@/components/ui/Note';
import { formatDate, formatMetres } from '@/i18n/format';
import { localName } from '@/i18n/text';
import { countList } from '@/server/modules/stock/counts';
import { supplyList } from '@/server/modules/stock/supplies';
import type { Viewer } from '@/server/permissions';
import type { TabProps } from './text';

/** What to count: the cloths that have waited longest first, then the supplies. */
export async function CountTab({ viewer, locale, t }: TabProps & { viewer: Viewer }) {
  const [cloths, supplies] = await Promise.all([countList(viewer), supplyList(viewer)]);
  return (
    <>
      <Note tone="info">
        <b>{t('count.how')}</b>
        <span className="block font-normal">{t('count.howBody')}</span>
      </Note>
      <Card title={t('count.cloths')}>
        {cloths.length ? (
          <ul className="m-0 flex list-none flex-col p-0">
            {cloths.map((c) => (
              <li key={c.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-line py-2.5 last:border-b-0 last:pb-0">
                <span className="flex min-w-0 flex-[1_1_220px] flex-col items-start gap-1 font-semibold">
                  <ClothName cloth={c} locale={locale} sub={[t('rolls', { count: c.rolls.length }), formatMetres(c.leftCm, locale), c.countedAt ? t('countedOn', { date: formatDate(c.countedAt, locale) }) : t('never')].join(' · ')} />
                  {c.unsaid ? <Chip tone="late">{t('count.waits', { count: c.unsaid })}</Chip> : null}
                </span>
                <ButtonLink href={`/stock/count/${c.id}`} size="sm" aria-label={t('count.title', { cloth: localName(locale, c.nameAr, c.nameEn) })}>
                  {t('count.start')}
                </ButtonLink>
              </li>
            ))}
          </ul>
        ) : (
          <p className="m-0 text-muted">{t('count.none')}</p>
        )}
      </Card>
      <Card
        title={t('count.supplies')}
        actions={
          supplies.length ? (
            <ButtonLink href="/stock/count/supplies" size="sm" aria-label={t('count.supplies')}>
              {t('count.start')}
            </ButtonLink>
          ) : null
        }
      >
        <p className="m-0 text-muted">{t(supplies.length ? 'count.suppliesBody' : 'supplies.empty')}</p>
      </Card>
    </>
  );
}
