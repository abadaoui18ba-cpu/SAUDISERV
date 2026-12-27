import { getLocale, getTranslations } from 'next-intl/server';
import { Chip } from '@/components/ui/Chip';
import type { ModuleName } from '@/domain/modules';
import { PACK_ITEMS, type PackCounts, type PackItem, type PackLimits } from '@/domain/packs';
import { isFull, sectionNames, usedText } from './packText';

/**
 * How much of a plan a shop has open (decisions 317 and 318), item by item: "2 of 3", or "2, no
 * limit", with a word where it is full; and the sections it gives (decision 420). Setup shows it, and
 * the owner's subscription page.
 */
export async function PlanUseList({
  limits,
  counts,
  sections,
  items = PACK_ITEMS,
  label,
}: {
  limits: PackLimits;
  counts: PackCounts;
  sections: readonly ModuleName[];
  items?: readonly PackItem[];
  label?: string;
}) {
  const [t, name, locale] = await Promise.all([getTranslations('packs'), getTranslations('activity.modules'), getLocale()]);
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
      {sections.length ? (
        <div className="flex min-w-0 flex-col">
          <dt className="text-[12.5px] text-muted">{t('sections')}</dt>
          <dd className="m-0 font-semibold">{sectionNames(name, sections, locale)}</dd>
        </div>
      ) : null}
    </dl>
  );
}
