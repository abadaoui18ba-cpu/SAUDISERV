import { getTranslations } from 'next-intl/server';
import { Chip } from '@/components/ui/Chip';
import { PACK_ITEMS, type PackCounts, type PackItem, type PackLimits } from '@/domain/packs';
import { isFull, usedText } from './packText';

/**
 * How much of a plan a shop has open (decisions 317 and 318), item by item: "2 of 3", or "2, no
 * limit", with a word where it is full. Setup shows it, and the owner's subscription page.
 */
export async function PlanUseList({ limits, counts, items = PACK_ITEMS, label }: { limits: PackLimits; counts: PackCounts; items?: readonly PackItem[]; label?: string }) {
  const t = await getTranslations('packs');
  return (
    <dl aria-label={label} className="m-0 grid grid-cols-[repeat(auto-fit,minmax(9.5rem,1fr))] gap-x-4 gap-y-2.5 text-[14.5px]">
      {items.map((item) => (
        <div key={item} className="flex min-w-0 flex-col">
          <dt className="text-[12.5px] text-muted">{t(`items.${item}`)}</dt>
          <dd className="m-0 flex flex-wrap items-center gap-1.5 font-semibold [font-variant-numeric:tabular-nums]">
            {usedText(t, limits, counts, item)}
            {isFull(limits, counts, item) ? <Chip tone="tape">{t('full')}</Chip> : null}
          </dd>
        </div>
      ))}
    </dl>
  );
}
