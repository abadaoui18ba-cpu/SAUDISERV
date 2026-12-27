import { getLocale, getTranslations } from 'next-intl/server';
import { ButtonLink } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Chip } from '@/components/ui/Chip';
import { Icon } from '@/components/ui/Icon';
import { formatDay } from '@/i18n/format';
import type { CustomerReach } from '@/server/modules/registry';

/** The thobes on a loyalty card: one circle for each it asks for. */
export function Stamps({ filled, every }: { filled: number; every: number }) {
  return (
    <span aria-hidden="true" className="flex flex-wrap gap-1.5">
      {Array.from({ length: every }, (_, i) => (
        <i key={i} className={`grid size-6 place-items-center rounded-full border ${i < filled ? 'border-brand bg-brand text-brand-ink' : 'border-dashed border-muted bg-surface'}`}>
          {i < filled ? <Icon name="check" size={13} /> : null}
        </i>
      ))}
    </span>
  );
}

/** On a customer's page: their loyalty card, and the days their family needs thobes by (decisions 477 and 478). */
export async function ReachCard({ customerId, reach, writes }: { customerId: string; reach: CustomerReach; writes: boolean }) {
  const { card, occasions } = reach;
  if (!card && !occasions.length && !writes) return null;
  const [t, locale] = await Promise.all([getTranslations('customers.reach'), getLocale()]);
  return (
    <Card
      title={t(card ? 'titleCard' : 'title')}
      titleId="reach"
      actions={
        writes ? (
          <ButtonLink href={`/marketing/occasions/new?customer=${customerId}`} size="sm" prefetch={false}>
            <Icon name="plus" size={16} />
            {t('add')}
          </ButtonLink>
        ) : null
      }
    >
      {card ? (
        <div className="flex flex-col gap-2">
          <Stamps filled={card.filled} every={card.every} />
          <p className="m-0">
            {card.earned > 0 ? <strong>{t('earned', { count: card.earned })}</strong> : t('left', { filled: card.filled, count: card.every - card.filled })}
          </p>
        </div>
      ) : null}
      {occasions.length ? (
        <ul className="m-0 flex list-none flex-col p-0" aria-label={t('occasions')}>
          {occasions.map((o) => (
            <li key={o.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-line py-2 last:border-b-0">
              <span className="min-w-0 flex-[1_1_160px] font-semibold">{t(`kinds.${o.kind}`)}</span>
              <span className="text-muted">{formatDay(o.day, locale, true)}</span>
              <Chip tone="idle">{t('pieces', { count: o.pieces })}</Chip>
            </li>
          ))}
        </ul>
      ) : (
        <p className="m-0 text-muted">{t('none')}</p>
      )}
    </Card>
  );
}
