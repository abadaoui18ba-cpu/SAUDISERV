import type { Metadata } from 'next';
import { getLocale, getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { HandButtons, ToSendCard } from '@/components/messages/ToSend';
import { relDay, STATE_TONE } from '@/components/orders/text';
import { CounterApproveButton, DesignButtonForm, OrderFromDesign, SendForm } from '@/components/studio/DesignForms';
import { CustomerDesigns, editorPerson } from '@/components/studio/DesignPage';
import { StudioEditor } from '@/components/studio/StudioEditor';
import { MeasureStrip, StudioPassport } from '@/components/studio/StudioPassport';
import { BackLink } from '@/components/ui/BackLink';
import { Chip } from '@/components/ui/Chip';
import { Note } from '@/components/ui/Note';
import { riyadhDay } from '@/domain/calendar';
import { designNumber } from '@/domain/design';
import { orderNumber } from '@/domain/order';
import { can, canManageShop, canOpen } from '@/domain/roles';
import { formatDate, formatDateTime } from '@/i18n/format';
import { isolate, localName } from '@/i18n/text';
import { getDesign, type DesignView } from '@/server/designs';
import { designOrders } from '@/server/orders';
import { screenMessages } from '@/server/i18n';
import { measurementUnit } from '@/server/preferences';
import { requireSection } from '@/server/viewer';
import { approveAtCounterAction, copyDesignAction, saveDesignAction, sendDesignAction, stopLinkAction } from '../actions';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('studio'))('title') };
}

type Param = string | string[] | undefined;
const one = (value: Param) => (typeof value === 'string' ? value : '');
type T = Awaited<ReturnType<typeof getTranslations<'studio'>>>;

/** One design in the studio: its choices, the figure, the codes and price, the link and the history. */
export default async function DesignPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ saved?: Param }> }) {
  const viewer = await requireSection('studio');
  const [{ id }, search] = await Promise.all([params, searchParams]);
  const [design, unit, t, locale] = await Promise.all([getDesign(viewer, id), measurementUnit(), getTranslations('studio'), getLocale()]);
  if (!design) notFound();
  const saved = one(search.saved);

  return (
    <>
      <BackLink href="/studio" label={t('back')} />
      {saved === 'new' || saved === 'copy' ? (
        <div role="status">
          <Note tone="good" icon="check">
            {saved === 'new' ? t('save.created') : t('actions.copied')}
          </Note>
        </div>
      ) : null}
      <CustomerDesigns designs={design.designs} currentId={design.id} />
      <StudioEditor
        key={design.id}
        design={{
          id: design.id,
          number: designNumber(design.number),
          status: design.status,
          version: design.version,
          revision: design.revision,
          spec: design.spec,
          toSend: design.status === 'sent' && design.message?.task === 'waiting',
        }}
        initialSpec={design.spec}
        person={editorPerson(design.person)}
        catalog={design.catalog}
        approvedPrice={design.approval ? design.price : null}
        unit={unit}
        save={saveDesignAction.bind(null, design.id)}
        canSetPrices={canManageShop(viewer.role) && can(viewer.role, 'editPrices')}
        passport={<StudioPassport person={design.person} unit={unit} />}
        sheetMeasurements={design.person.measurements ? <MeasureStrip values={design.person.measurements.values} unit="cm" /> : null}
        panelTop={<PanelTop design={design} locale={locale} t={t} />}
        actions={<Actions design={design} takesOrders={can(viewer.role, 'takeOrders') && canOpen(viewer.role, 'orders')} opensOrders={canOpen(viewer.role, 'orders')} locale={locale} t={t} />}
        approve={approveAtCounterAction.bind(null, { id: design.id })}
        signatureUrl={design.approval?.hasSignature ? `/studio/${design.id}/approval/${design.approval.version}/signature` : null}
        shop={{ nameAr: viewer.shopNameAr, nameEn: viewer.shopNameEn }}
        screenMessages={screenMessages()}
      />
    </>
  );
}

/** What the customer asked for, or how the version was approved. */
function PanelTop({ design, locale, t }: { design: DesignView; locale: string; t: T }) {
  const approval = design.approval;
  return (
    <>
      {design.changeNote ? (
        <Note tone="bad" icon="alert">
          <b>{t('lock.note')}:</b>{' '}
          <span dir="auto" className="whitespace-pre-line">
            {design.changeNote}
          </span>
        </Note>
      ) : null}
      {approval ? (
        <div className="flex flex-col gap-2 rounded-lg border border-line bg-surface-2 p-2.5">
          <p className="m-0 font-semibold text-good">
            {approval.channel === 'counter'
              ? t('approval.counter', { date: formatDateTime(approval.approvedAt, locale), name: isolate(localName(locale, approval.staffNameAr ?? '', approval.staffNameEn)) })
              : t('approval.link', { date: formatDateTime(approval.approvedAt, locale) })}
          </p>
          {approval.hasSignature ? (
            <figure className="m-0 flex flex-col gap-1">
              <figcaption className="text-xs text-muted">{t('approval.signature')}</figcaption>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={`/studio/${design.id}/approval/${approval.version}/signature`}
                alt={t('approval.signature')}
                width={640}
                height={200}
                className="h-14 w-auto self-start rounded bg-white"
              />
            </figure>
          ) : null}
        </div>
      ) : null}
    </>
  );
}

/** Ordering, sending, the link's state, a copy, the orders and the history (under the price). */
function Actions({ design, takesOrders, opensOrders, locale, t }: { design: DesignView; takesOrders: boolean; opensOrders: boolean; locale: string; t: T }) {
  const link = design.link;
  // The approval message the shop sends itself (decision 342): right under the button while it is to send, then beside its link.
  const message = design.status === 'approved' ? null : design.message;
  return (
    <>
      {design.status === 'approved' && takesOrders ? (
        <OrderFromDesign href={`/orders/new?customer=${design.person.customerId}&profile=${design.person.profileId}&design=${design.id}`} />
      ) : null}
      {design.status === 'approved' ? (
        <DesignButtonForm action={copyDesignAction.bind(null, design.id)} label={t('actions.copy')} icon="copy" />
      ) : (
        <SendForm
          // A new version starts with nothing sent.
          key={design.version}
          action={sendDesignAction.bind(null, design.id)}
          revision={design.revision}
          again={design.status === 'sent'}
          linkOpen={link?.state === 'open'}
        />
      )}
      {message?.task ? <ToSendCard message={message} /> : null}
      {design.status === 'approved' ? null : <CounterApproveButton />}
      {link && design.status !== 'approved' ? (
        <section aria-labelledby="link-title" className="flex flex-col gap-1.5 rounded-lg border border-line p-2.5">
          <h3 id="link-title" className="m-0 text-[13px] font-bold">
            {t('link.title')}
          </h3>
          <p className="m-0 text-[12.5px] text-muted">
            {t(message ? 'link.madeAt' : 'link.sentAt', { date: formatDateTime(link.createdAt, locale) })}{' '}
            {link.state === 'expired'
              ? t('link.expired', { date: formatDate(link.expiresAt, locale) })
              : link.state === 'stopped'
                ? t('link.stopped')
                : link.state === 'open'
                  ? t('link.expires', { date: formatDate(link.expiresAt, locale) })
                  : null}{' '}
            {link.openedAt ? t('link.opened', { date: formatDateTime(link.openedAt, locale) }) : t('link.notOpened')}
          </p>
          {message && !message.task ? <HandButtons message={message} small /> : null}
          {link.state === 'open' ? (
            <>
              <DesignButtonForm action={stopLinkAction.bind(null, design.id)} label={t('link.stop')} icon="x" variant="danger" />
              <p className="m-0 text-[12.5px] text-muted">{t('link.stopHint')}</p>
            </>
          ) : null}
        </section>
      ) : null}
      {opensOrders ? <DesignOrders designId={design.id} approved={design.status === 'approved'} locale={locale} t={t} /> : null}
      <Timeline design={design} locale={locale} t={t} />
    </>
  );
}

/** The orders made from this design, newest first, with where each stands. */
async function DesignOrders({ designId, approved, locale, t }: { designId: string; approved: boolean; locale: string; t: T }) {
  const viewer = await requireSection('studio');
  const [orders, to] = await Promise.all([designOrders(viewer, designId), getTranslations('orders')]);
  if (!orders.length && !approved) return null;
  const today = riyadhDay(new Date());
  return (
    <section aria-labelledby="design-orders" className="flex flex-col gap-1">
      <h3 id="design-orders" className="m-0 text-[13px] font-bold text-muted">
        {t('orders.title')}
      </h3>
      {orders.length ? (
        <ul className="m-0 flex list-none flex-col p-0">
          {orders.map((o) => (
            <li key={o.id} className="flex flex-wrap items-center gap-x-2 gap-y-1 border-b border-line py-1.5 last:border-b-0">
              <Link href={`/orders/${o.number}`} className="font-bold text-info underline underline-offset-[3px] [font-variant-numeric:tabular-nums]">
                <bdi dir="ltr">{orderNumber(o.number)}</bdi>
              </Link>
              <small className="text-xs text-muted">{t('orders.version', { version: o.version })}</small>
              <Chip tone={STATE_TONE[o.state]}>{to(`states.${o.state}`)}</Chip>
              <small className="ms-auto text-xs text-muted">{to('page.promised', { date: relDay(to, o.promisedOn, today, locale) })}</small>
            </li>
          ))}
        </ul>
      ) : (
        <p className="m-0 text-[12.5px] text-muted">{t('orders.none')}</p>
      )}
    </section>
  );
}

const DOT: Record<DesignView['events'][number]['kind'], string> = {
  created: 'bg-idle',
  copied: 'bg-idle',
  new_version: 'bg-idle',
  sent: 'bg-info',
  approved_counter: 'bg-good',
  approved_link: 'bg-good',
  change_requested: 'bg-bad',
  link_stopped: 'bg-late',
};

/** The design's history (the prototype's `.tl`), newest first. */
function Timeline({ design, locale, t }: { design: DesignView; locale: string; t: T }) {
  return (
    <section aria-labelledby="history-title" className="flex flex-col gap-1">
      <h3 id="history-title" className="m-0 text-[13px] font-bold text-muted">
        {t('timeline.title')}
      </h3>
      <ul className="relative m-0 flex list-none flex-col p-0 before:absolute before:inset-y-4 before:start-[4px] before:w-0.5 before:bg-(image:--stitch-v)">
        {design.events.map((e, i) => {
          const who = e.staffNameAr ? localName(locale, e.staffNameAr, e.staffNameEn) : t('timeline.byCustomer');
          const what =
            e.kind === 'copied'
              ? t('timeline.copied', { number: isolate(e.note ?? '') })
              : e.kind === 'new_version' || e.kind === 'approved_counter' || e.kind === 'approved_link'
                ? t(`timeline.${e.kind}`, { version: e.version })
                : e.kind === 'sent'
                  ? t(`timeline.sentBy.${e.channel === 'whatsapp' || e.channel === 'sms' ? e.channel : 'hand'}`)
                  : t(`timeline.${e.kind}`);
          return (
            <li key={i} className="flex items-start gap-2.5 py-2">
              <span aria-hidden="true" className={`relative mt-[5px] size-2.5 flex-none rounded-full shadow-[0_0_0_3px_var(--surface)] ${DOT[e.kind]}`} />
              <span className="flex min-w-0 flex-col">
                <b className="font-semibold">{what}</b>
                <small className="text-[12.5px] text-muted">
                  {formatDateTime(e.at, locale)} · <bdi>{who}</bdi>
                </small>
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
