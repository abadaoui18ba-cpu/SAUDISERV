import type { Metadata } from 'next';
import { getLocale, getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { ActionForm, FormMessage } from '@/components/forms/ActionForm';
import { SubmitButton } from '@/components/forms/fields';
import { IdleLock } from '@/components/production/IdleLock';
import { PinPad } from '@/components/production/PinPad';
import { WorkerScreen } from '@/components/production/WorkerScreen';
import { Avatar } from '@/components/ui/Avatar';
import { buttonClass, ButtonLink } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Icon } from '@/components/ui/Icon';
import { Note } from '@/components/ui/Note';
import { PageHeader } from '@/components/ui/PageHeader';
import { riyadhTime } from '@/domain/calendar';
import { WORK_STAGES, WORKER_IDLE_MINUTES } from '@/domain/production';
import { localName, ltr } from '@/i18n/text';
import { measurementUnit } from '@/server/preferences';
import { workerQueue } from '@/server/production';
import { currentDevice, tabletClock, tabletViewer, tabletWorkers, type TabletWorker } from '@/server/workshop';
import { clockAction, lockAction, unlockAction, workshopPieceAction } from './actions';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('production'))('workshop.title') };
}

type Search = Promise<{ worker?: string | string[]; ended?: string | string[] }>;

/** How long the worker's time on the tablet has left, by the server's clock. */
const timeLeft = (until: Date) => until.getTime() - Date.now();

/**
 * The workshop tablet (brief: "the shop signs the device in once, and each worker uses a 4-digit
 * PIN to take and finish pieces"): the workers' names, a name's PIN, then that worker's screen
 * until they lock it or leave it unused for a few minutes.
 */
export default async function WorkshopPage({ searchParams }: { searchParams: Search }) {
  const [device, query, locale, to, tr, tw] = await Promise.all([
    currentDevice(),
    searchParams,
    getLocale(),
    getTranslations('orders'),
    getTranslations('roles'),
    getTranslations('production.workshop'),
  ]);
  if (!device) {
    return (
      <Card title={tw('notTablet')}>
        <p className="m-0">{tw('notTabletBody')}</p>
        <ButtonLink href="/sign-in" variant="primary" className="self-start">
          {tw('signIn')}
        </ButtonLink>
      </Card>
    );
  }

  if (device.paused || device.locked) {
    // Paused by Khayt's team (decision 281) or locked when its free days or paid time ended (decision 294).
    return (
      <Card title={tw(device.paused ? 'shopPaused' : 'shopLocked')}>
        <p className="m-0">{tw(device.paused ? 'shopPausedBody' : 'shopLockedBody')}</p>
      </Card>
    );
  }

  const actor = tabletViewer(device);
  if (actor && device.worker) {
    const [queue, unit, clock] = await Promise.all([workerQueue(actor, actor.staffId), measurementUnit(), tabletClock(actor)]);
    return (
      <>
        <IdleLock until={device.worker.until.toISOString()} left={timeLeft(device.worker.until)} />
        <PageHeader
          title={localName(locale, device.worker.nameAr, device.worker.nameEn)}
          subtitle={`${tr(device.worker.role)} · ${tw('lockHint', { minutes: WORKER_IDLE_MINUTES })}`}
          actions={
            <form action={lockAction}>
              <button type="submit" className={buttonClass('secondary', 'md')}>
                <Icon name="exit" size={18} />
                {tw('lock')}
              </button>
            </form>
          }
        />
        {clock ? (
          <ActionForm action={clockAction.bind(null, clock.inNow ? 'out' : 'in')} className="flex flex-wrap items-center gap-3 rounded-card border border-line bg-surface p-4">
            <p className="m-0 min-w-0 flex-1 text-base font-semibold">{clock.at ? tw(clock.inNow ? 'clock.since' : 'clock.left', { time: ltr(riyadhTime(clock.at)) }) : tw('clock.notYet')}</p>
            <FormMessage />
            <SubmitButton variant={clock.inNow ? 'secondary' : 'primary'}>{tw(clock.inNow ? 'clock.out' : 'clock.in')}</SubmitButton>
          </ActionForm>
        ) : null}
        {queue ? <WorkerScreen queue={queue} self action={workshopPieceAction} unit={unit} orderLinks={false} /> : null}
      </>
    );
  }

  const workers = await tabletWorkers(device);
  const asked = typeof query.worker === 'string' ? query.worker : '';
  const chosen = workers.find((w) => w.id === asked && w.hasPin && w.gate === 'open');
  if (chosen) {
    const name = localName(locale, chosen.nameAr, chosen.nameEn);
    return (
      <Card className="items-center py-6">
        <Avatar name={name} />
        <h1 className="m-0 text-center text-2xl font-bold">
          <bdi>{name}</bdi>
        </h1>
        <p className="m-0 -mt-2 text-muted">{tr(chosen.role)}</p>
        <PinPad
          action={unlockAction}
          staffId={chosen.id}
          label={tw('pinFor', { name })}
          hint={tw('pinHint')}
          texts={{ keypad: tw('keypad'), clear: tw('clear'), delete: tw('delete'), open: tw('open') }}
        />
        <Link href="/workshop" className="font-semibold text-info underline underline-offset-[3px]">
          {tw('other')}
        </Link>
      </Card>
    );
  }

  return (
    <>
      <PageHeader title={tw('who')} subtitle={tw('whoHint')} />
      {query.ended ? <Note tone="info">{tw('ended', { minutes: WORKER_IDLE_MINUTES })}</Note> : null}
      {workers.length ? (
        WORK_STAGES.map((stage) => {
          const here = workers.filter((w) => w.stage === stage);
          if (!here.length) return null;
          const id = `stage-${stage}`;
          return (
            <section key={stage} aria-labelledby={id} className="flex flex-col gap-2.5">
              <h2 id={id} className="k-sec m-0 text-base font-bold">
                {to(`stages.${stage}`)}
              </h2>
              <ul className="m-0 grid list-none grid-cols-[repeat(auto-fill,minmax(220px,1fr))] gap-2.5 p-0">
                {here.map((w) => (
                  <li key={w.id}>
                    <WorkerTile worker={w} locale={locale} role={tr(w.role)} tw={tw} />
                  </li>
                ))}
              </ul>
            </section>
          );
        })
      ) : (
        <p className="m-0 rounded-card border border-line bg-surface p-4 text-muted">{tw('noWorkers')}</p>
      )}
    </>
  );
}

/** A name on the first screen: tapped to type its PIN, or saying why it can't be. */
function WorkerTile({ worker: w, locale, role, tw }: { worker: TabletWorker; locale: string; role: string; tw: Awaited<ReturnType<typeof getTranslations<'production.workshop'>>> }) {
  const name = localName(locale, w.nameAr, w.nameEn);
  const closed = !w.hasPin ? tw('noPin') : w.gate === 'wait' ? tw('paused') : w.gate === 'stopped' ? tw('stopped') : null;
  const body = (
    <>
      <Avatar name={name} />
      <span className="flex min-w-0 flex-col">
        <b className="truncate text-[15px] font-semibold">
          <bdi>{name}</bdi>
        </b>
        <small className={`text-xs ${closed ? 'font-semibold text-late' : 'text-muted'}`}>{closed ?? role}</small>
      </span>
    </>
  );
  const tile = 'flex min-h-16 items-center gap-3 rounded-card border border-line p-3';
  return closed ? (
    <div className={`${tile} border-dashed`}>{body}</div>
  ) : (
    <Link href={`/workshop?worker=${w.id}`} className={`${tile} bg-surface text-ink no-underline hover:bg-surface-2`}>
      {body}
    </Link>
  );
}
