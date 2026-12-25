import { getLocale, getTranslations } from 'next-intl/server';
import Link from 'next/link';
import type { FormAction } from '@/components/forms/state';
import { relDay } from '@/components/orders/text';
import { specLines } from '@/components/studio/spec-lines';
import { lookOf } from '@/components/thobe/spec';
import { ThobeFigure } from '@/components/thobe/ThobeFigure';
import { Chip } from '@/components/ui/Chip';
import { Icon } from '@/components/ui/Icon';
import { Kpi, KpiList } from '@/components/ui/Kpi';
import { Note } from '@/components/ui/Note';
import { designNumber } from '@/domain/design';
import { fromMm, MEASURES, type Measure, type Unit } from '@/domain/measurements';
import { orderNumber, type Stage } from '@/domain/order';
import { measureChanges } from '@/domain/order-item';
import { PROBLEM_NOTE_MAX } from '@/domain/production';
import { formatDate } from '@/i18n/format';
import { isolate, localName } from '@/i18n/text';
import type { QueueCard, WorkerQueue } from '@/server/production';
import { CutCloth, CutRoll } from './CutCloth';
import { PieceButton, PieceForm, PieceText, ProductionForms } from './forms';
import { ReworkForm } from './ReworkForm';

type Texts = {
  locale: string;
  t: Awaited<ReturnType<typeof getTranslations<'production'>>>;
  to: Awaited<ReturnType<typeof getTranslations<'orders'>>>;
  ts: Awaited<ReturnType<typeof getTranslations<'studio'>>>;
  tc: Awaited<ReturnType<typeof getTranslations<'catalog'>>>;
  tcu: Awaited<ReturnType<typeof getTranslations<'customers'>>>;
};

/** The card's edge: red when late, the tape's yellow when at risk (the prototype's `.sc.bad` and `.sc.warn`). */
const EDGE: Partial<Record<QueueCard['state'], string>> = { late: 'border-s-bad', atRisk: 'border-s-tape' };
const DUE: Partial<Record<QueueCard['state'], string>> = { late: 'text-bad', atRisk: 'text-late' };

/**
 * A worker's screen (V.station), signed in or on the workshop tablet: their figures, their
 * pieces most urgent first with every code and measurement, and those of their stage nobody has
 * yet. `self` says the worker is the one acting; otherwise a supervisor gives them pieces.
 */
export async function WorkerScreen({
  queue,
  self,
  action,
  unit,
  orderLinks,
}: {
  queue: WorkerQueue;
  self: boolean;
  action: FormAction;
  unit: Unit;
  /** The viewer opens orders: numbers link to them */
  orderLinks: boolean;
}) {
  const [locale, t, to, ts, tc, tcu] = await Promise.all([
    getLocale(),
    getTranslations('production'),
    getTranslations('orders'),
    getTranslations('studio'),
    getTranslations('catalog'),
    getTranslations('customers'),
  ]);
  const texts: Texts = { locale, t, to, ts, tc, tcu };
  const pieces = queue.mine.reduce((sum, c) => sum + c.quantity, 0);
  const orders = new Set(queue.mine.map((c) => c.orderId)).size;
  const late = queue.mine.filter((c) => c.state === 'late').length;
  const worker = localName(locale, queue.worker.nameAr, queue.worker.nameEn);
  const card = (c: QueueCard, first: boolean) => (
    <PieceCard key={c.itemId} card={c} first={first} self={self} worker={worker} workerId={queue.worker.id} unit={unit} orderLinks={orderLinks} texts={texts} today={queue.today} />
  );

  return (
    <>
      <KpiList>
        <Kpi label={t('station.queue')} value={pieces} sub={t('station.orders', { count: orders })} />
        <Kpi label={t('station.finished')} value={queue.finishedToday} sub={t('station.pieces', { count: queue.finishedToday })} tone={queue.finishedToday ? 'good' : undefined} />
        <Kpi label={t('station.late')} value={late} sub={t('station.lateHint')} tone={late ? 'bad' : undefined} />
      </KpiList>
      <ProductionForms action={action}>
        <section aria-labelledby="mine" className="flex flex-col gap-3.5">
          <h2 id="mine" className="k-sec m-0 text-base font-bold">
            {t('station.mine')}
          </h2>
          {queue.mine.length ? (
            queue.mine.map((c, i) => card(c, i === 0))
          ) : (
            <p className="m-0 rounded-card border border-line bg-surface p-4 text-muted">{t('station.empty')}</p>
          )}
        </section>
        {queue.waiting.length ? (
          <section aria-labelledby="waiting" className="flex flex-col gap-3.5">
            <h2 id="waiting" className="k-sec m-0 text-base font-bold">
              {t('station.waiting', { stage: to(`stages.${queue.worker.stage}`) })}
            </h2>
            {queue.waiting.map((c) => card(c, false))}
          </section>
        ) : null}
      </ProductionForms>
    </>
  );
}

/** A piece with everything needed to make it (the prototype's `.sc`), and what the worker can do with it. */
function PieceCard({
  card: c,
  first,
  self,
  worker,
  workerId,
  unit,
  orderLinks,
  texts,
  today,
}: {
  card: QueueCard;
  first: boolean;
  self: boolean;
  worker: string;
  workerId: string;
  unit: Unit;
  orderLinks: boolean;
  texts: Texts;
  today: WorkerQueue['today'];
}) {
  const { locale, t, to, ts, tc, tcu } = texts;
  const stage = (s: Stage) => to(`stages.${s}`);
  const number = orderNumber(c.number);
  const id = `queue-${c.itemId}`;
  const garment = localName(locale, c.garment.nameAr, c.garment.nameEn);
  const lines = c.design ? specLines(ts, tc, c.design.spec, c.garment.code === 'kid_thobe').slice(1) : [];
  const addOns = c.addOns.map((a) => localName(locale, a.nameAr, a.nameEn));
  const who = [c.personName, c.customerName].filter((n): n is string => !!n);
  const m = c.measurements;
  // What the shop changed on the order since it was taken (decision 354): the sheet in the worker's hand may be older.
  const changed = m && c.was ? new Map(measureChanges(c.was.mm, m).map((x) => [x.measure, x.from])) : new Map<Measure, number>();

  return (
    <article aria-labelledby={id} className={`flex flex-wrap gap-4 rounded-card border border-s-[6px] border-line bg-surface p-3.5 ${EDGE[c.state] ?? 'border-s-info'}`}>
      <div className={`grid flex-[0_0_150px] place-items-center self-start overflow-hidden rounded-lg bg-stage ${first ? 'wide:flex-[0_0_300px]' : ''}`}>
        {c.design ? (
          <ThobeFigure look={lookOf(c.design.spec, 'front')} measurements={null} />
        ) : (
          <span aria-hidden="true" className="p-5 font-display text-[54px] font-bold text-ink [font-variant-numeric:tabular-nums]">
            {c.quantity}
          </span>
        )}
      </div>
      <div className="flex min-w-0 flex-[1_1_380px] flex-col gap-2.5">
        <div className="flex flex-wrap items-center gap-2">
          {orderLinks ? (
            <Link id={id} href={`/orders/${c.number}?tab=production`} className="text-lg font-bold text-info underline underline-offset-[3px]">
              <bdi dir="ltr">{number}</bdi>
            </Link>
          ) : (
            <b id={id} className="text-lg">
              <bdi dir="ltr">{number}</bdi>
            </b>
          )}
          {c.pieces > 1 ? <span className="text-sm text-muted">{t('board.piece', { position: c.position })}</span> : null}
          {c.rush ? <Chip tone="dark">{to('rush')}</Chip> : null}
          {c.reworks ? <Chip tone="bad">{t('board.reworks', { count: c.reworks })}</Chip> : null}
          <span className={`ms-auto text-sm font-semibold ${DUE[c.state] ?? ''}`}>{t('station.due', { date: relDay(to, c.promisedOn, today, locale) })}</span>
        </div>
        <h3 className="m-0 text-xl font-bold">
          {to('item', { quantity: c.quantity, name: garment })}{' '}
          <small className="text-[13px] font-normal text-muted">
            {who.map((n, i) => (
              <span key={i}>
                {i ? ' · ' : null}
                <bdi>{n}</bdi>
              </span>
            ))}
            {c.design ? <> · {t('station.design', { number: isolate(designNumber(c.design.number)), version: c.design.version })}</> : null}
          </small>
        </h3>
        {lines.length ? (
          <dl className="m-0 flex flex-wrap gap-1.5">
            {lines.map((l) => (
              <div key={l.term} className="min-w-[62px] rounded-md border border-line bg-surface-2 px-2 py-1">
                <dt className="text-[11.5px] text-muted">{l.term}</dt>
                <dd className="m-0 flex items-center gap-1.5 font-semibold">
                  {l.swatch ? <span aria-hidden="true" className="size-3 flex-none rounded-full border border-line" style={{ background: l.swatch }} /> : null}
                  <span>
                    {l.parts.map((p, i) => (
                      <span key={i}>
                        {i ? ' · ' : null}
                        {p.kind === 'code' ? <bdi dir="ltr">{p.text}</bdi> : p.kind === 'typed' ? <bdi>{p.text}</bdi> : p.text}
                      </span>
                    ))}
                  </span>
                </dd>
              </div>
            ))}
          </dl>
        ) : null}
        {addOns.length ? (
          <p className="m-0">
            <span className="text-muted">{to('page.addOns')}:</span> <b className="font-semibold">{addOns.join(' · ')}</b>
          </p>
        ) : null}
        {c.sentBack ? (
          <Note tone="bad">{t('sentBack', { stage: c.sentBack.stage ? stage(c.sentBack.stage) : '–', note: isolate(c.sentBack.note) })}</Note>
        ) : null}
        {c.measuredAgainAt ? <Note tone="bad">{t('station.measuredAgain', { date: formatDate(c.measuredAgainAt, locale) })}</Note> : null}
        {m ? (
          <div className="flex flex-col gap-1">
            <p className="m-0 text-xs font-semibold text-muted">{to('print.measurements', { unit: tcu(`units.${unit}`) })}</p>
            {c.was && changed.size ? <p className="m-0 font-semibold text-late">{t('station.changed', { date: formatDate(c.was.at, locale) })}</p> : null}
            <dl className="m-0 flex flex-wrap gap-1.5">
              {MEASURES.map((k) => {
                const from = changed.get(k);
                return (
                  <div key={k} className={`min-w-[62px] rounded-md border px-2 py-1 ${from === undefined ? 'border-line bg-surface-2' : 'border-tape bg-late-bg'}`}>
                    <dt className="text-[11.5px] text-muted">{tcu(`measures.${k}`)}</dt>
                    <dd className="m-0 font-semibold [font-variant-numeric:tabular-nums]">
                      {fromMm(m[k], unit)}
                      {from === undefined ? null : <small className="ms-1 font-normal text-late">{t('station.was', { value: fromMm(from, unit) })}</small>}
                    </dd>
                  </div>
                );
              })}
            </dl>
          </div>
        ) : null}
        {c.note ? (
          <Note tone="info" icon="edit">
            <span className="whitespace-pre-line">{t('station.note', { note: c.note })}</span>
          </Note>
        ) : null}
        {c.preferences ? (
          <Note tone="late">
            <span className="whitespace-pre-line">{t('station.preferences', { note: c.preferences })}</span>
          </Note>
        ) : null}
        {c.problem ? (
          <p className="m-0 flex items-start gap-2 font-semibold text-late">
            <Icon name="alert" size={16} className="mt-0.5 flex-none" />
            <span className="min-w-0">{t('board.problem', { note: c.problem })}</span>
          </p>
        ) : null}
        {c.cloth ? <CutCloth cloth={c.cloth} locale={locale} t={t} /> : null}
        <Actions card={c} self={self} worker={worker} workerId={workerId} stage={stage} locale={locale} t={t} />
        {c.mine && c.canSendBack ? <ReworkForm itemId={c.itemId} stages={c.reworkStages} t={t} stage={stage} /> : null}
      </div>
    </article>
  );
}

/** Done (or passed, at the check), take it or give it, and report a problem. */
function Actions({
  card: c,
  self,
  worker,
  workerId,
  stage,
  locale,
  t,
}: {
  card: QueueCard;
  self: boolean;
  worker: string;
  workerId: string;
  stage: (s: Stage) => string;
  locale: string;
  t: Texts['t'];
}) {
  const done = c.mine && c.canAdvance && c.next;
  const take = !c.mine && c.canTake;
  if (!done && !take && !c.canReportProblem) return null;
  return (
    // In one line with the button under the cutter's roll, until the problem is being typed.
    <div className="flex flex-wrap items-end gap-2 has-[[data-problem][open]]:items-start">
      {done && c.next ? (
        <PieceForm itemId={c.itemId} from={c.stage} change="next" className="flex min-w-0 flex-col items-start gap-2">
          {c.cloth ? <CutRoll cloth={c.cloth} locale={locale} t={t} /> : null}
          <PieceButton variant="primary" size="md" icon="check">
            {c.stage === 'qc' ? t('station.pass') : t('station.done', { stage: stage(c.next) })}
          </PieceButton>
        </PieceForm>
      ) : null}
      {take ? (
        <PieceForm itemId={c.itemId} from={c.stage} change="take" fields={{ workerId }}>
          <PieceButton variant={c.canAdvance && !self ? 'secondary' : 'primary'} size="md">
            {self ? t('station.take') : t('station.takeFor', { worker: isolate(worker.split(' ')[0] ?? worker) })}
          </PieceButton>
        </PieceForm>
      ) : null}
      {c.canReportProblem ? (
        <details data-problem="" className="group min-w-0 flex-[1_1_220px]">
          <summary className="inline-flex min-h-[42px] cursor-pointer list-none items-center gap-1.5 rounded-full border border-line bg-surface px-[18px] font-semibold text-ink hover:bg-surface-2 max-wide:min-h-11 [&::-webkit-details-marker]:hidden">
            <Icon name="alert" size={16} />
            {t('station.problemOpen')}
          </summary>
          <PieceForm itemId={c.itemId} from={c.stage} change="problem" className="mt-2 flex flex-col gap-2">
            <PieceText name="note" label={t('station.problemLabel')} maxLength={PROBLEM_NOTE_MAX} />
            <PieceButton size="md" className="self-start">
              {t('station.problemSubmit')}
            </PieceButton>
          </PieceForm>
        </details>
      ) : null}
    </div>
  );
}
