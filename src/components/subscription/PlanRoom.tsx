import { getTranslations } from 'next-intl/server';
import type { ReactNode } from 'react';
import { ButtonLink } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import type { PackItem } from '@/domain/packs';
import type { PlanUse } from '@/server/limits';
import { isFull, usedText } from './packText';

/**
 * Setup's word on what the plan covers (decision 317), beside the button that adds: how much of
 * it is used, item by item, and once none of them has room, the way to change the plan in the
 * button's place. Without limits in force (the free days, Khayt's demo shop), the button alone.
 * The server refuses what passes a limit whatever this shows (src/server/limits.ts).
 */
export async function PlanRoom({ use, items, children }: { use: PlanUse; items: readonly PackItem[]; children: ReactNode }) {
  const limits = use.limits;
  if (!limits) return children;
  const [t, ts] = await Promise.all([getTranslations('packs'), getTranslations('subscription.setup')]);
  const full = items.every((item) => isFull(limits, use.counts, item));
  return (
    <div className="flex flex-wrap items-center justify-end gap-x-3 gap-y-2">
      <ul aria-label={ts('yourPlanNone')} className="m-0 flex list-none flex-wrap items-center gap-x-3 gap-y-1 p-0 text-[13px] text-muted">
        {items.map((item) => (
          <li key={item} className="flex items-center gap-1.5">
            <span>
              {t(`items.${item}`)}: <b className="font-semibold text-ink [font-variant-numeric:tabular-nums]">{usedText(t, limits, use.counts, item)}</b>
            </span>
            {isFull(limits, use.counts, item) ? <Chip tone="tape">{t('full')}</Chip> : null}
          </li>
        ))}
      </ul>
      {full ? (
        <ButtonLink href="/subscribe" variant="secondary">
          {ts('change')}
        </ButtonLink>
      ) : (
        children
      )}
    </div>
  );
}
