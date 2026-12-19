import { getTranslations } from 'next-intl/server';
import type { ReactNode } from 'react';
import { PageHeader } from '@/components/ui/PageHeader';

export type Milestone = 'M1' | 'M2' | 'M3' | 'M4' | 'M5' | 'M6' | 'M7' | 'M8' | 'M9';

/**
 * Stands in for a screen while it is being built, and says so plainly.
 * Every one of these is replaced by the real screen before release 1.
 */
export async function SectionPlaceholder({ title, milestone, children }: { title: string; milestone: Milestone; children?: ReactNode }) {
  const t = await getTranslations();
  return (
    <>
      <PageHeader title={title} />
      {children}
      <section className="k-sewn flex flex-col items-start gap-3 rounded-card border border-line bg-surface p-6">
        <span className="inline-flex items-center rounded-full bg-idle-bg px-[9px] py-0.5 text-[11.5px] font-bold text-idle">
          {t('placeholder.badge')}
        </span>
        <p className="m-0 text-muted">{t('placeholder.body', { milestone, name: t(`milestones.${milestone}`) })}</p>
      </section>
    </>
  );
}
