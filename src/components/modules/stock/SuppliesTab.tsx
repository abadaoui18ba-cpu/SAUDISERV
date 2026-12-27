import Link from 'next/link';
import { ButtonLink } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Chip } from '@/components/ui/Chip';
import { Icon } from '@/components/ui/Icon';
import { Note } from '@/components/ui/Note';
import { Rows } from '@/components/ui/Rows';
import { isolate, localName } from '@/i18n/text';
import { supplyList } from '@/server/modules/stock/supplies';
import type { Viewer } from '@/server/permissions';
import { comingText } from './Coming';
import { quantityText, type TabProps } from './text';

const TONE = { none: 'bad', low: 'late', enough: 'good' } as const;

/** Buttons, interlining, thread: what there is, and how many thobes it is enough for. */
export async function SuppliesTab({ viewer, locale, t, done }: TabProps & { viewer: Viewer; /** How many a count has just corrected */ done: number | null }) {
  const supplies = await supplyList(viewer);
  return (
    <>
      {done === null ? null : (
        <Note tone="good" icon="check">
          <span role="status">{t('count.suppliesSaved', { changed: done })}</span>
        </Note>
      )}
      <div className="flex flex-wrap items-center gap-2.5">
        <p className="m-0 min-w-0 flex-[1_1_280px] text-muted">{t('supplies.how')}</p>
        {supplies.length ? <ButtonLink href="/stock/count/supplies">{t('supplies.count')}</ButtonLink> : null}
        <ButtonLink href="/stock/supplies/new" variant={supplies.length ? 'secondary' : 'primary'}>
          <Icon name="plus" />
          {t('supplies.new')}
        </ButtonLink>
      </div>
      {supplies.length ? (
        <Rows
          label={t('supplies.title')}
          columns={[
            { key: 'item', head: t('columns.item') },
            { key: 'left', head: t('columns.inStock'), n: true },
            { key: 'min', head: t('columns.minimum'), n: true },
            { key: 'per', head: t('columns.perThobe'), n: true },
            { key: 'enough', head: t('columns.enoughFor'), n: true },
            { key: 'state', head: t('columns.state') },
          ]}
          rows={supplies.map((s) => ({
            key: s.id,
            name: (
              <Link href={`/stock/supplies/${s.id}`} prefetch={false} className="text-inherit underline decoration-line underline-offset-[3px] hover:decoration-ink">
                <bdi>{localName(locale, s.nameAr, s.nameEn)}</bdi>
              </Link>
            ),
            cells: [
              <span key="left" className="flex flex-col">
                <b>{quantityText(t, s.leftQty, s.unit)}</b>
                {s.coming.length ? <small className="text-[12.5px] text-muted">{t('coming.amount', { amount: isolate(comingText(s.coming, (sum) => quantityText(t, sum, s.unit), (count) => t('coming.packs', { count }))) })}</small> : null}
              </span>,
              s.min === null ? '—' : quantityText(t, s.min, s.unit),
              s.perThobe ? quantityText(t, s.perThobe, s.unit) : '—',
              s.enough === null ? '—' : t('thobes', { count: s.enough }),
            ],
            chip: s.active ? <Chip tone={TONE[s.state]}>{t('supplies.state', { state: s.state })}</Chip> : <Chip>{t('supplies.off')}</Chip>,
            action: (
              <ButtonLink href={`/stock/supplies/${s.id}`} size="sm" aria-label={`${t('supplies.receive')}: ${localName(locale, s.nameAr, s.nameEn)}`}>
                {t('supplies.receive')}
              </ButtonLink>
            ),
          }))}
        />
      ) : (
        <Card>
          <p className="m-0 text-muted">{t('supplies.empty')}</p>
        </Card>
      )}
    </>
  );
}
