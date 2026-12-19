import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { lookOf } from '@/components/thobe/spec';
import { ThobeFigure } from '@/components/thobe/ThobeFigure';
import { Chip } from '@/components/ui/Chip';
import { designNumber } from '@/domain/design';
import { isolate } from '@/i18n/text';
import type { DesignListItem } from '@/server/designs';
import { designName, STATUS_TONE } from './text';

/**
 * A design in a list (the prototype's `.dzt`): the thobe, its name, number and version, who it
 * is for and where it stands.
 */
export async function DesignCard({ design, current = false, showCustomer = true }: { design: DesignListItem; current?: boolean; showCustomer?: boolean }) {
  const [t, tc] = await Promise.all([getTranslations('studio'), getTranslations('catalog')]);
  const forWhom = showCustomer && design.customerName !== design.profileName ? `${design.profileName} · ${design.customerName}` : design.profileName;
  return (
    <Link
      href={`/studio/${design.id}`}
      aria-current={current ? 'page' : undefined}
      className="flex min-w-0 items-center gap-2.5 rounded-card border border-line bg-surface p-2 pe-3 text-ink no-underline hover:border-ink aria-[current=page]:border-ink aria-[current=page]:shadow-[inset_0_0_0_1px_var(--ink)]"
    >
      <span className="w-[52px] flex-none overflow-hidden rounded-md bg-stage">
        {design.spec ? <ThobeFigure look={lookOf(design.spec, 'front')} measurements={null} thumb lazy /> : null}
      </span>
      <span className="flex min-w-0 flex-col items-start gap-0.5">
        <b className="max-w-full truncate text-[13px]">{designName(tc, design.spec)}</b>
        <small className="text-xs text-muted [font-variant-numeric:tabular-nums]">
          {t('numberVersion', { number: isolate(designNumber(design.number)), version: design.version })}
        </small>
        <small dir="auto" className="max-w-full truncate text-xs text-muted">
          {forWhom}
        </small>
        <Chip tone={STATUS_TONE[design.status]}>{tc(`statuses.${design.status}`)}</Chip>
      </span>
    </Link>
  );
}
