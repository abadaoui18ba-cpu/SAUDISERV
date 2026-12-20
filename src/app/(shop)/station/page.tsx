import type { Metadata } from 'next';
import { getLocale, getTranslations } from 'next-intl/server';
import { productionAction } from '@/app/actions/production';
import { WorkerScreen } from '@/components/production/WorkerScreen';
import { PageHeader } from '@/components/ui/PageHeader';
import { SegLinks } from '@/components/ui/SegLinks';
import { canAssign, stageOfRole } from '@/domain/production';
import { canOpen } from '@/domain/roles';
import { localName } from '@/i18n/text';
import { measurementUnit } from '@/server/preferences';
import { workerQueue, workshopWorkers } from '@/server/production';
import { requireSection } from '@/server/viewer';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('production'))('station.title') };
}

type Search = Promise<{ worker?: string | string[] }>;

/**
 * The workshop screen, signed in (V.station): a worker sees their own; those who assign work
 * open any worker's, as the worker sees it, and give them the pieces nobody has. On the workshop
 * tablet the same screen opens with the worker's PIN (/workshop).
 */
export default async function StationPage({ searchParams }: { searchParams: Search }) {
  const viewer = await requireSection('station');
  const [query, locale, t, tr, unit] = await Promise.all([searchParams, getLocale(), getTranslations('production'), getTranslations('roles'), measurementUnit()]);
  const assigns = canAssign(viewer.role);
  const workers = assigns ? await workshopWorkers(viewer.tenantId) : [];
  const asked = typeof query.worker === 'string' ? query.worker : '';
  const own = stageOfRole(viewer.role) ? viewer.staffId : null;
  const workerId = (assigns && workers.some((w) => w.id === asked) ? asked : null) ?? own ?? workers[0]?.id ?? null;
  const queue = workerId ? await workerQueue(viewer, workerId) : null;

  return (
    <>
      <PageHeader title={t('station.title')} subtitle={t('station.lead')} />
      {assigns && workers.length ? (
        <SegLinks
          label={t('station.worker')}
          items={workers.map((w) => {
            const name = localName(locale, w.nameAr, w.nameEn);
            return {
              key: w.id,
              href: `/station?worker=${w.id}`,
              current: w.id === workerId,
              label: (
                <>
                  <bdi className="truncate">{name.split(' ')[0]}</bdi>
                  <i className="text-xs font-normal not-italic opacity-80">{tr(w.role)}</i>
                </>
              ),
            };
          })}
        />
      ) : null}
      {queue ? (
        <WorkerScreen queue={queue} self={queue.worker.id === viewer.staffId} action={productionAction} unit={unit} orderLinks={canOpen(viewer.role, 'orders')} />
      ) : (
        <p className="m-0 rounded-card border border-line bg-surface p-4 text-muted">{t('station.noWorkers')}</p>
      )}
    </>
  );
}
