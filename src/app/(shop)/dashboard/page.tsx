import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { hideChecklistAction } from '@/app/(shop)/settings/actions';
import { SectionPlaceholder } from '@/components/shell/SectionPlaceholder';
import { buttonClass, ButtonLink } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { Icon } from '@/components/ui/Icon';
import { canManageShop } from '@/domain/roles';
import { setupProgress } from '@/server/shops';
import { requireSection, type Viewer } from '@/server/viewer';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('nav.sections'))('dashboard') };
}

/** The owner's first steps, as the prototype's step cards, until done or put away. */
async function StartHere({ viewer }: { viewer: Viewer }) {
  const progress = await setupProgress(viewer);
  const steps = [
    { key: 'profile', done: progress.profileDone, href: '/settings/shop' },
    { key: 'addresses', done: progress.addressesDone, href: '/settings/branches' },
    { key: 'prices', done: progress.pricesDone, href: '/settings/catalog' },
    { key: 'team', done: progress.people > 1, href: '/settings/team/new' },
    { key: 'invite', done: progress.joined > 1, href: '/settings/team' },
  ] as const;
  if (progress.hidden || steps.every((s) => s.done)) return null;
  const t = await getTranslations('checklist');

  return (
    <section aria-labelledby="start-here" className="flex flex-col gap-3">
      <div className="flex flex-wrap items-end gap-2">
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <h2 id="start-here" className="k-sec m-0 text-[17px] font-bold">
            {t('title')}
          </h2>
          <p className="m-0 text-muted">{t('lead')}</p>
        </div>
        <form action={hideChecklistAction}>
          <button type="submit" className={buttonClass('quiet', 'sm')}>
            {t('hide')}
          </button>
        </form>
      </div>
      <ol className="m-0 grid list-none grid-cols-[repeat(auto-fit,minmax(min(100%,220px),1fr))] gap-3 p-0">
        {steps.map((step, i) => (
          <li key={step.key} className="relative flex flex-col items-start gap-2 rounded-card border border-line bg-surface p-4">
            <span aria-hidden="true" className="absolute end-3.5 top-3 font-display text-[26px] font-bold text-line">
              {i + 1}
            </span>
            <h3 className="m-0 pe-8 text-[15px]">{t(`${step.key}.title`)}</h3>
            <p className="m-0 flex-1 text-[13px] text-muted">{t(`${step.key}.body`)}</p>
            {step.done ? (
              <Chip tone="good">
                <Icon name="check" size={14} className="me-1" />
                {t('done')}
              </Chip>
            ) : (
              <ButtonLink href={step.href} size="sm">
                {t(`${step.key}.action`)}
              </ButtonLink>
            )}
          </li>
        ))}
      </ol>
    </section>
  );
}

export default async function DashboardPage() {
  const viewer = await requireSection('dashboard');
  const t = await getTranslations('nav.sections');
  return (
    <SectionPlaceholder title={t('dashboard')} milestone="M9">
      {canManageShop(viewer.role) ? <StartHere viewer={viewer} /> : null}
    </SectionPlaceholder>
  );
}
