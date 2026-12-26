import type { Metadata } from 'next';
import { getLocale, getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import type { ReactNode } from 'react';
import { productionAction } from '@/app/actions/production';
import { ContactLinks } from '@/components/customers/ContactLinks';
import { ButtonForm, CancelForm, DeliveryForm, FittingForm, PromisedForm } from '@/components/orders/OrderChanges';
import { MessageItem, placeholderLabels } from '@/components/messages/MessageItem';
import { ToSendCard } from '@/components/messages/ToSend';
import { OrderStatus } from '@/components/link/OrderStatus';
import { CustomerLinkCard, InvoiceCard } from '@/components/orders/OrderDocuments';
import { CorrectionForm, HandOverForm, PaymentForm } from '@/components/orders/PaymentForms';
import { PieceClothLine } from '@/components/orders/PieceClothLine';
import { changesLine, Remeasured } from '@/components/orders/Remeasured';
import { SaleBack, SaleHeader, SaleOverview, SoldWith } from '@/components/orders/Sale';
import { itemsLine, relDay, STATE_TONE, tapeTone } from '@/components/orders/text';
import { Tape } from '@/components/orders/Tape';
import { PieceButton, PieceForm, PieceSelect, ProductionForms } from '@/components/production/forms';
import { ReworkForm } from '@/components/production/ReworkForm';
import { designName } from '@/components/studio/text';
import { lookOf } from '@/components/thobe/spec';
import { ThobeFigure } from '@/components/thobe/ThobeFigure';
import { BackLink } from '@/components/ui/BackLink';
import { buttonClass, ButtonLink } from '@/components/ui/Button';
import { Card, CardTable, DefinitionList } from '@/components/ui/Card';
import { Chip } from '@/components/ui/Chip';
import { Icon } from '@/components/ui/Icon';
import { LinkedText } from '@/components/ui/LinkedText';
import { Note } from '@/components/ui/Note';
import { SegLinks } from '@/components/ui/SegLinks';
import { riyadhDay, riyadhTime } from '@/domain/calendar';
import { designNumber } from '@/domain/design';
import { invoiceNumber, type InvoiceType } from '@/domain/invoice';
import { fromMm, MEASURES, type Unit } from '@/domain/measurements';
import { orderNumber, parseOrderNumber, vatIncluded, type Stage } from '@/domain/order';
import { measureChanges } from '@/domain/order-item';
import { opensModule } from '@/domain/modules';
import { isWorkStage } from '@/domain/production';
import { canOpen } from '@/domain/roles';
import { formatDate, formatDateTime, formatDay, formatMoney, formatTime, signedMoney } from '@/i18n/format';
import { isolate, localName } from '@/i18n/text';
import { canPrint } from '@/server/documents/access';
import { getOrder, type OrderEventDetail, type OrderItemView, type OrderView } from '@/server/orders';
import { measurementUnit } from '@/server/preferences';
import { orderProduction } from '@/server/production';
import { requireSection, type Viewer } from '@/server/viewer';
import {
  answerMeasurementsAction,
  bookFittingAction,
  cancelOrderAction,
  changeDeliveryAction,
  changePromisedAction,
  closeFittingAction,
  correctPaymentAction,
  handOverAction,
  issueInvoiceAction,
  recordPaymentAction,
  retryOrderMessageAction,
  sendReceiptAction,
  stopOrderMessageAction,
  stopReceiptAction,
} from '../actions';

type Params = Promise<{ number: string }>;
type Search = Promise<Record<string, string | string[] | undefined>>;
type T = Awaited<ReturnType<typeof getTranslations<'orders'>>>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const [{ number }, t] = await Promise.all([params, getTranslations('orders')]);
  const n = parseOrderNumber(decoded(number));
  return { title: n === null ? t('title') : t('number', { number: orderNumber(n) }) };
}

/** The number as typed in the address (A-1042, Arabic digits); a broken escape stays as it is. */
function decoded(segment: string): string {
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment;
  }
}

const TABS = ['overview', 'production', 'measurements', 'payments', 'customer', 'timeline'] as const;
type Tab = (typeof TABS)[number];

/**
 * An order (the prototype's drawer, as a page): where it stands, its tabs, and the changes the
 * counter can make while it is open. Its production tab moves the pieces between stages (M5);
 * its payments tab takes payments, and once every piece is ready the order is handed over with
 * its pickup code (M6); its customer view shows the order as the customer's link shows it, the link
 * itself, and the messages the shop sent about it (M7). A message the shop sends itself waits at
 * the top until someone sends it (decision 342).
 */
export default async function OrderPage({ params, searchParams }: { params: Params; searchParams: Search }) {
  const viewer = await requireSection('orders');
  const [{ number }, query, locale, t, ts] = await Promise.all([params, searchParams, getLocale(), getTranslations('orders'), getTranslations('sale')]);
  const order = await getOrder(viewer, decoded(number));
  if (!order) notFound();
  // A typed address (/orders/A-1042) settles on the plain one.
  if (number !== String(order.number)) redirect(`/orders/${order.number}`);

  const seesCustomers = canOpen(viewer.role, 'customers');
  // What was sold at the counter was made nowhere here, and the cash customer gets no link.
  const tabs = TABS.filter((x) => (x !== 'measurements' || seesCustomers) && (!order.sale || !['production', 'measurements'].includes(x)) && (x !== 'customer' || !order.customer.walkIn));
  const asked = typeof query.tab === 'string' ? query.tab : '';
  const tab: Tab = tabs.find((x) => x === asked) ?? 'overview';
  const open = order.state !== 'cancelled' && order.state !== 'delivered';
  const href = (x: Tab) => (x === 'overview' ? `/orders/${order.number}` : `/orders/${order.number}?tab=${x}`);

  return (
    <>
      {order.sale && order.products ? <BackLink href="/products?tab=sales" label={ts('all')} /> : <BackLink href="/orders" label={t('back')} />}
      {order.sale ? <SaleHeader order={order} locale={locale} /> : <Header order={order} printSheet={canPrint(viewer.role, 'sheet')} sell={ts('sellWith')} locale={locale} t={t} />}
      {query.print === 'failed' ? (
        <Note tone="bad" icon="alert">
          <span role="alert">{t('print.failed')}</span>
        </Note>
      ) : null}
      {query.done === 'created' ? (
        <Note tone="good" icon="check">
          <span role="status">{t('take.created', { number: orderNumber(order.number) })}</span>
        </Note>
      ) : null}
      {query.done === 'paid' ? (
        <Note tone="good" icon="check">
          <span role="status">{t('page.payments.done')}</span>
        </Note>
      ) : null}
      {query.done === 'corrected' ? (
        <Note tone="good" icon="check">
          <span role="status">{t('page.payments.fix.done')}</span>
        </Note>
      ) : null}
      {query.done === 'remeasured' || query.done === 'measuresKept' ? (
        <Note tone="good" icon="check">
          <span role="status">{t(query.done === 'remeasured' ? 'remeasured.used' : 'remeasured.kept', { number: isolate(orderNumber(order.number)) })}</span>
        </Note>
      ) : null}
      {query.done === 'before' ? (
        <Note tone="late">
          <span role="status">{(await getTranslations('forms'))('savedBefore')}</span>
        </Note>
      ) : null}
      {order.sale && (query.done === 'takenBack' || query.done === 'exchanged') ? (
        <Note tone="good" icon="check">
          <span role="status">{ts(`done.${query.done}`)}</span>
        </Note>
      ) : null}
      {query.done === 'handed' && order.deliveredAt ? (
        <Note tone={order.balance > 0 ? 'late' : 'good'} icon="check">
          <span role="status">
            {handedText(order, locale, t)}
            {query.receipt === 'queued' ? ` ${t('page.receipt.sentAtHandover')}` : null}
          </span>
        </Note>
      ) : null}
      {order.cancelledAt ? (
        <Note tone="bad" icon="x">
          {order.sale ? ts('takenBack', { date: formatDate(order.cancelledAt, locale), reason: isolate(order.cancelReason ?? '') }) : t('page.cancelled', { date: formatDate(order.cancelledAt, locale), reason: order.cancelReason ?? '' })}
        </Note>
      ) : null}
      {order.newer ? (
        <Remeasured
          number={order.number}
          newer={order.newer}
          name={order.profile.name}
          what={t('remeasured.here')}
          stage={order.stage}
          unit={await measurementUnit()}
          actions={
            order.canEdit
              ? {
                  use: answerMeasurementsAction.bind(null, 'order', order.id, order.newer.setId, true),
                  keep: answerMeasurementsAction.bind(null, 'order', order.id, order.newer.setId, false),
                }
              : null
          }
        />
      ) : null}
      {/* On the customer's tab they are in the list of messages. */}
      {order.canHandOver && tab !== 'customer' ? order.messages.map((m) => <ToSendCard key={m.id} message={m} />) : null}
      <div className="grid items-start gap-4 wide:grid-cols-[minmax(0,1fr)_minmax(280px,340px)]">
        <div className="flex min-w-0 flex-col gap-3">
          <SegLinks label={t('page.tabs.label')} items={tabs.map((x) => ({ key: x, href: href(x), current: x === tab, label: t(`page.tabs.${x}`) }))} />
          {tab === 'overview' && order.sale ? <SaleOverview order={order} seesCustomers={seesCustomers} locale={locale} /> : null}
          {tab === 'overview' && !order.sale ? <Overview order={order} seesCustomers={seesCustomers} seesStudio={canOpen(viewer.role, 'studio')} seesStock={opensModule(viewer.role, 'stock')} locale={locale} t={t} /> : null}
          {tab === 'production' ? <Production order={order} viewer={viewer} locale={locale} t={t} /> : null}
          {tab === 'measurements' ? <MeasurementsTab order={order} locale={locale} t={t} /> : null}
          {tab === 'payments' ? <Payments order={order} viewer={viewer} fix={typeof query.fix === 'string' ? query.fix : ''} locale={locale} t={t} /> : null}
          {tab === 'customer' ? <CustomerView order={order} viewer={viewer} t={t} /> : null}
          {tab === 'timeline' ? <Timeline order={order} locale={locale} t={t} ts={ts} /> : null}
        </div>
        {hasChanges(order, open) ? <Changes order={order} open={open} locale={locale} t={t} /> : null}
        {order.sale && order.products && !order.cancelledAt ? <SaleBack number={order.number} /> : null}
      </div>
    </>
  );
}

/** Number, state, customer, what and when (the drawer's header), and the tape. */
function Header({ order, printSheet, sell, locale, t }: { order: OrderView; printSheet: boolean; sell: string; locale: string; t: T }) {
  const items = itemsLine(
    t,
    order.items.map((i) => ({ quantity: i.quantity, nameAr: i.garment.nameAr, nameEn: i.garment.nameEn })),
    locale,
  );
  const percent = Math.round(order.progress * 100);
  return (
    <>
      <header className="k-title flex flex-col gap-1">
        <p className="m-0 flex flex-wrap items-center gap-2">
          <b dir="ltr" className="text-[15px] [font-variant-numeric:tabular-nums]">
            {orderNumber(order.number)}
          </b>
          <Chip tone={STATE_TONE[order.state]}>{t(`states.${order.state}`)}</Chip>
          {order.rush ? <Chip tone="dark">{t('rush')}</Chip> : null}
          {order.type !== 'new' ? <Chip tone="info">{t(`types.${order.type}`)}</Chip> : null}
          {order.cancelledAt ? null : (
            <span className="ms-auto flex flex-wrap gap-2">
              {/* Plain links: the PDFs are made on request, never prefetched. */}
              <a href={`/orders/${order.number}/receipt`} target="_blank" rel="noopener" className={buttonClass('secondary', 'sm')}>
                <Icon name="print" size={16} />
                {t('print.receipt')}
              </a>
              <a href={`/orders/${order.number}/tag`} target="_blank" rel="noopener" className={buttonClass('secondary', 'sm')}>
                <Icon name="print" size={16} />
                {t('print.tag')}
              </a>
              {printSheet ? (
                <a href={`/orders/${order.number}/sheet`} target="_blank" rel="noopener" className={buttonClass('secondary', 'sm')}>
                  <Icon name="print" size={16} />
                  {t('print.sheet')}
                </a>
              ) : null}
              {order.products ? <ButtonLink href={`/products/sell?order=${order.number}`} variant="secondary" size="sm"><Icon name="plus" size={16} />{sell}</ButtonLink> : null}
            </span>
          )}
        </p>
        <h1 className="m-0 text-[28px] leading-tight font-semibold max-wide:text-2xl">
          {order.customer.deleted ? t('page.deletedCustomer') : <bdi>{order.customer.name}</bdi>}
        </h1>
        <p className="m-0 text-muted">
          {items} ·{' '}
          <span className={order.state === 'late' ? 'font-semibold text-bad' : ''}>{t('page.promised', { date: relDay(t, order.promisedOn, order.today, locale) })}</span>
        </p>
      </header>
      <Tape value={order.progress} tone={tapeTone(order.state)} label={t('progress', { percent })} />
    </>
  );
}

/* ---------- overview ---------- */

async function Overview({ order, seesCustomers, seesStudio, seesStock, locale, t }: { order: OrderView; seesCustomers: boolean; seesStudio: boolean; seesStock: boolean; locale: string; t: T }) {
  const [tc, ts] = await Promise.all([getTranslations('catalog'), getTranslations('sale')]);
  const { customer, profile } = order;
  const designs = order.items.flatMap((i) => (i.design ? [{ item: i, design: i.design }] : []));
  const direct = order.items.filter((i) => !i.design && i.basePrice !== null);
  const fitting = fittingText(order, locale, t);
  const link = (n: number) => (
    <Link key={n} href={`/orders/${n}`} className="text-info underline underline-offset-[3px] [font-variant-numeric:tabular-nums]">
      <bdi dir="ltr">{orderNumber(n)}</bdi>
    </Link>
  );
  const who = customer.deleted ? (
    <span className="text-muted">{t('page.deletedCustomer')}</span>
  ) : (
    <>
      {seesCustomers ? (
        <Link href={`/customers/${customer.id}?p=${profile.id}`} className="text-info underline underline-offset-[3px]">
          <bdi>{customer.name}</bdi>
        </Link>
      ) : (
        <bdi>{customer.name}</bdi>
      )}
      {profile.relation !== 'self' ? (
        <>
          {' · '}
          <bdi>{profile.name}</bdi>
        </>
      ) : null}
      {customer.call ? <ContactLinks mobile={customer.call} className="mt-1.5" /> : null}
    </>
  );
  const rows: { term: ReactNode; value: ReactNode; key: string }[] = [
    { key: 'customer', term: t('page.customer'), value: who },
    {
      key: 'items',
      term: t('page.items'),
      value: `${itemsLine(
        t,
        order.items.map((i) => ({ quantity: i.quantity, nameAr: i.garment.nameAr, nameEn: i.garment.nameEn })),
        locale,
      )} · ${t(`types.${order.type}`)}`,
    },
  ];
  if (direct.length) {
    const names = direct.flatMap((i) => i.addOns.map((a) => localName(locale, a.nameAr, a.nameEn)));
    rows.push({ key: 'addOns', term: t('page.addOns'), value: names.length ? names.join(' · ') : '–' });
  }
  rows.push(
    { key: 'branch', term: t('page.branch'), value: localName(locale, order.branch.nameAr, order.branch.nameEn) },
    { key: 'handover', term: t('page.handover'), value: `${order.delivery ? t('page.deliveryDriver') : t('page.pickup')} · ${t('page.code', { code: order.pickupCode })}` },
  );
  if (order.delivery && order.deliveryNote) {
    const address = (
      <bdi>
        <LinkedText text={order.deliveryNote} />
      </bdi>
    );
    rows.push({ key: 'deliveryNote', term: t('page.deliveryNote'), value: address });
  }
  rows.push({ key: 'fitting', term: t('page.fitting'), value: fitting });
  for (const i of order.items) {
    if (i.cloth) rows.push({ key: `cloth-${i.id}`, term: t('page.cloth.term'), value: <PieceClothLine cloth={i.cloth} href={seesStock ? `/stock/orders/${order.number}` : null} locale={locale} t={t} /> });
    if (i.note) rows.push({ key: `note-${i.id}`, term: t('page.note'), value: <bdi className="whitespace-pre-line">{i.note}</bdi> });
  }
  rows.push({
    key: 'taken',
    term: t('page.taken'),
    value: t('page.takenValue', { date: formatDate(order.createdAt, locale), name: isolate(localName(locale, order.createdByAr, order.createdByEn)) }),
  });
  if (order.soldWith.length) rows.push({ key: 'soldWith', term: ts('soldWith'), value: <SoldWith sales={order.soldWith} locale={locale} /> });
  if (order.reworkOf) rows.push({ key: 'reworkOf', term: t('page.reworkOf'), value: link(order.reworkOf.number) });
  if (order.reworks.length) {
    rows.push({
      key: 'reworks',
      term: t('page.reworks'),
      value: order.reworks.map((r, n) => (
        <span key={r.number}>
          {n ? '، ' : null}
          {link(r.number)}
        </span>
      )),
    });
  }

  return (
    <Card>
      {designs.map(({ item, design }) => (
        <div key={item.id} className="flex flex-wrap items-center gap-2.5 rounded-lg border border-line bg-surface-2 p-2 pe-3">
          <span className="w-[52px] flex-none overflow-hidden rounded-md bg-stage">
            <ThobeFigure look={lookOf(design.spec, 'front')} measurements={null} thumb />
          </span>
          <span className="flex min-w-0 flex-[1_1_200px] flex-col gap-0.5">
            <b className="text-[13.5px]">{designName(tc, design.spec)}</b>
            <small className="text-xs text-muted">
              {t('page.design')}{' '}
              {t('page.frozen', { number: isolate(designNumber(design.number)), version: design.version, cloth: tc(`cloths.${design.spec.cloth}`) })}
            </small>
          </span>
          {seesStudio ? (
            <ButtonLink href={`/studio/${design.id}`} size="sm" variant="secondary">
              {t('page.openDesign')}
            </ButtonLink>
          ) : null}
        </div>
      ))}
      <DefinitionList items={rows} />
      {customer.notes ? (
        <Note>
          <bdi className="whitespace-pre-line">{customer.notes}</bdi>
        </Note>
      ) : null}
    </Card>
  );
}

/** "Sat 26 Dec 5:00 pm", "… · done", or "Not booked". */
function fittingText(order: OrderView, locale: string, t: T): string {
  const f = order.fitting;
  if (!f) return t('page.fittingNone');
  const at = `${relDay(t, riyadhDay(f.at), order.today, locale)} ${formatTime(riyadhTime(f.at), locale)}`;
  return f.status === 'done' ? t('page.fittingDone', { date: at }) : at;
}

/* ---------- production ---------- */

/**
 * Each piece's stages (the prototype's `.steps`): done (by whom, when), in progress, waiting,
 * with who works each stage, and the moves the viewer may make: finish the stage, move back to
 * put a mistake right, and at the quality check send back for rework with the reason.
 */
async function Production({ order, viewer, locale, t }: { order: OrderView; viewer: Viewer; locale: string; t: T }) {
  const [tp, production] = await Promise.all([getTranslations('production'), orderProduction(viewer, order.id)]);
  if (!production) return null;
  const many = production.pieces.length > 1;
  const stage = (s: Stage) => t(`stages.${s}`);
  const person = (p: { nameAr: string; nameEn: string | null }) => localName(locale, p.nameAr, p.nameEn);
  return (
    <ProductionForms action={productionAction}>
      {production.pieces.map((piece) => {
        const item = order.items.find((i) => i.id === piece.itemId);
        const name = item ? t('item', { quantity: item.quantity, name: localName(locale, item.garment.nameAr, item.garment.nameEn) }) : '';
        const id = `piece-${piece.itemId}`;
        const workers = production.workers;
        return (
          <Card key={piece.itemId}>
            <section aria-label={many ? undefined : name} aria-labelledby={many ? id : undefined} className="flex flex-col gap-2">
              {many || piece.reworks ? (
                <div className="flex flex-wrap items-center gap-2">
                  {many ? (
                    <h2 id={id} className="m-0 text-[13px] font-bold text-muted">
                      {t('page.production.piece', { position: piece.position, item: name })}
                    </h2>
                  ) : null}
                  {piece.reworks ? <Chip tone="bad">{t('page.production.reworks', { count: piece.reworks })}</Chip> : null}
                </div>
              ) : null}
              {piece.cancelled ? (
                <Note tone="bad" icon="x">
                  {t('page.production.stopped')}
                </Note>
              ) : null}
              {piece.sentBack ? (
                <Note tone="bad">{tp('sentBack', { stage: piece.sentBack.stage ? stage(piece.sentBack.stage) : '–', note: isolate(piece.sentBack.note) })}</Note>
              ) : null}
              {piece.problem ? <Note tone="late">{t('page.production.problem', { note: piece.problem })}</Note> : null}
              <ol className="m-0 flex list-none flex-col p-0">
                {piece.stages.map((s, i) => {
                  const assigns = workers !== null && isWorkStage(s.stage) && piece.assignable.includes(s.stage);
                  const options = assigns && isWorkStage(s.stage) ? workers[s.stage] : [];
                  const kept = s.assignee && !options.some((w) => w.id === s.assignee?.id) ? [s.assignee] : [];
                  return (
                    <li
                      key={s.stage}
                      className={`relative flex flex-wrap items-center gap-x-3 gap-y-1 py-2 not-first:before:absolute not-first:before:start-[13px] not-first:before:-top-2.5 not-first:before:h-5 not-first:before:w-0.5 ${
                        s.state === 'waiting' ? 'not-first:before:bg-[repeating-linear-gradient(180deg,var(--line)_0_4px,transparent_4px_8px)]' : 'not-first:before:bg-tape'
                      }`}
                    >
                      <span
                        aria-hidden="true"
                        className={`relative z-[1] grid size-7 flex-none place-items-center rounded-full text-xs font-bold ${
                          s.state === 'done'
                            ? 'bg-good text-white'
                            : s.state === 'now'
                              ? 'bg-tape text-tape-ink shadow-[0_0_0_4px_color-mix(in_srgb,var(--tape)_30%,transparent)]'
                              : 'bg-idle-bg text-idle'
                        }`}
                      >
                        {s.state === 'done' ? <Icon name="check" size={14} /> : i + 1}
                      </span>
                      <span className="flex min-w-0 flex-[1_1_160px] flex-col">
                        <b className="font-semibold">{stage(s.stage)}</b>
                        <small className="text-[12.5px] text-muted">
                          {s.state === 'done' && s.doneAt
                            ? s.doneBy
                              ? t('page.production.doneBy', { worker: isolate(person(s.doneBy)), date: formatDateTime(s.doneAt, locale) })
                              : t('page.production.doneAt', { date: formatDateTime(s.doneAt, locale) })
                            : t(`page.production.${s.state}`)}
                          {!assigns && s.state !== 'done' && isWorkStage(s.stage) ? (
                            <>
                              {' · '}
                              {s.assignee ? t('page.production.assignee') + ': ' : null}
                              {s.assignee ? <bdi>{person(s.assignee)}</bdi> : t('page.production.unassigned')}
                            </>
                          ) : null}
                        </small>
                      </span>
                      {assigns ? (
                        <PieceForm itemId={piece.itemId} from={s.stage} change="assign" className="flex w-full items-end gap-1.5 ps-10 wide:w-56 wide:ps-0">
                          <div className="min-w-0 flex-1">
                            <PieceSelect
                              name="workerId"
                              label={t('page.production.assignTo', { stage: stage(s.stage) })}
                              hideLabel
                              submitOnChange
                              defaultValue={s.assignee?.id ?? ''}
                              options={[{ value: '', label: t('page.production.unassigned') }, ...[...kept, ...options].map((w) => ({ value: w.id, label: person(w) }))]}
                            />
                          </div>
                          <noscript>
                            <PieceButton>{t('page.production.assignSave')}</PieceButton>
                          </noscript>
                        </PieceForm>
                      ) : null}
                    </li>
                  );
                })}
              </ol>
              {workers !== null && piece.assignable.length > 0 ? <p className="m-0 text-[12.5px] text-muted">{t('page.production.assignHint')}</p> : null}
              {piece.canMoveBack || piece.canAdvance ? (
                <div className="flex flex-wrap justify-end gap-2">
                  {piece.canMoveBack && piece.previous ? (
                    <PieceForm itemId={piece.itemId} from={piece.stage} change="back">
                      <PieceButton size="md">{t('page.production.moveBack', { stage: stage(piece.previous) })}</PieceButton>
                    </PieceForm>
                  ) : null}
                  {piece.canAdvance ? (
                    <PieceForm itemId={piece.itemId} from={piece.stage} change="next">
                      <PieceButton variant="primary" size="md">
                        {piece.stage === 'new'
                          ? t('page.production.sendToCutting')
                          : piece.stage === 'qc'
                            ? t('page.production.passCheck')
                            : t('page.production.finish', { stage: stage(piece.stage) })}
                      </PieceButton>
                    </PieceForm>
                  ) : null}
                </div>
              ) : null}
              {piece.canSendBack ? <ReworkForm itemId={piece.itemId} stages={piece.reworkStages} t={tp} stage={stage} /> : null}
            </section>
          </Card>
        );
      })}
    </ProductionForms>
  );
}

/* ---------- measurements ---------- */

/** The measurements the pieces are made from: frozen when the order was taken, unless the shop changed them on it since. */
async function MeasurementsTab({ order, locale, t }: { order: OrderView; locale: string; t: T }) {
  const [tc, unit] = await Promise.all([getTranslations('customers'), measurementUnit()]);
  const edit = `/customers/${order.customer.id}?p=${order.profile.id}#passport`;
  return (
    <Card>
      <p className="m-0 text-muted">{t('page.measurements.lead')}</p>
      {order.items.map((item) => (
        <PieceMeasurements key={item.id} item={item} many={order.items.length > 1} unit={unit} edit={edit} locale={locale} t={t} tc={tc} />
      ))}
    </Card>
  );
}

async function PieceMeasurements({
  item,
  many,
  unit,
  edit,
  locale,
  t,
  tc,
}: {
  item: OrderItemView;
  many: boolean;
  unit: Unit;
  edit: string;
  locale: string;
  t: T;
  tc: Awaited<ReturnType<typeof getTranslations<'customers'>>>;
}) {
  const m = item.measurements;
  const name = t('item', { quantity: item.quantity, name: localName(locale, item.garment.nameAr, item.garment.nameEn) });
  const changes = m?.was ? measureChanges(m.was.values, m.values) : [];
  return (
    <section aria-label={name} className="flex flex-col gap-3">
      {m?.was && changes.length ? (
        <Note tone="info" icon="edit">
          {t('remeasured.onOrder', { date: formatDate(m.was.at, locale), changes: await changesLine(changes, unit) })}
        </Note>
      ) : null}
      {many ? <h2 className="m-0 text-[13px] font-bold text-muted">{t('page.production.piece', { position: item.position, item: name })}</h2> : null}
      {m ? (
        <>
          <div className="flex flex-wrap items-center gap-5">
            <div className="mx-auto w-full max-w-[260px] flex-[0_1_260px] overflow-hidden rounded-card bg-stage">
              <ThobeFigure
                measurements={m.values}
                labels={MEASURES.map((k, i) => ({ measure: k, number: i + 1, name: tc(`measures.${k}`), value: String(fromMm(m.values[k], unit)) }))}
                label={tc('measurements.figure', { name: name })}
              />
            </div>
            <dl className="m-0 grid min-w-0 flex-[1_1_300px] grid-cols-[repeat(auto-fit,minmax(min(100%,220px),1fr))] gap-x-5">
              {MEASURES.map((k, i) => (
                <div key={k} className="grid grid-cols-[22px_minmax(0,1fr)_auto_34px] items-center gap-2 border-b border-dashed border-line py-1.5">
                  <span aria-hidden="true" className="grid size-[22px] place-items-center rounded-full bg-brand text-[11px] font-bold text-brand-ink">
                    {i + 1}
                  </span>
                  <dt className="min-w-0">{tc(`measures.${k}`)}</dt>
                  <dd className="m-0 font-bold [font-variant-numeric:tabular-nums]">{fromMm(m.values[k], unit)}</dd>
                  <span className="text-[12.5px] text-muted">{tc(`units.${unit}`)}</span>
                </div>
              ))}
            </dl>
          </div>
          <p className="m-0 text-[12.5px] text-muted">
            {t('page.measurements.version', { date: formatDate(m.takenAt, locale), name: isolate(localName(locale, m.takenByAr ?? '–', m.takenByEn)) })}{' '}
            <Link href={edit} className="font-semibold text-ink underline underline-offset-4">
              {t('page.measurements.edit')}
            </Link>
          </p>
        </>
      ) : (
        <p className="m-0 text-muted">{t('page.measurements.none')}</p>
      )}
    </section>
  );
}

/* ---------- payments ---------- */

/** What the page says once the order is handed over, owed or not (decision 1). */
function handedText(order: OrderView, locale: string, t: T): string {
  if (order.balance <= 0) return t(order.delivery ? 'page.handoverForm.doneDelivery' : 'page.handoverForm.done');
  return t(order.delivery ? 'page.handoverForm.doneDeliveryOwed' : 'page.handoverForm.doneOwed', { amount: formatMoney(order.balance, locale) });
}

/**
 * What the order costs, what was paid, and its invoice. A payment recorded wrongly is corrected
 * here (decision 348): `fix` is the one whose form is open, kept in the address.
 */
async function Payments({ order, viewer, fix, locale, t }: { order: OrderView; viewer: Viewer; fix: string; locale: string; t: T }) {
  const here = `/orders/${order.number}?tab=payments`;
  const wrong = order.payments.find((p) => p.id === fix && p.correction) ?? null;
  const rows: { term: ReactNode; value: ReactNode; key: string }[] = order.items.flatMap((i) => {
    const line = { key: i.id, term: t('page.payments.line', { quantity: i.quantity, price: formatMoney(i.unitPrice, locale) }) };
    const total = i.total === 0 ? t('free') : formatMoney(i.total, locale);
    if (!i.discount) return [{ ...line, value: total }];
    // What it came to, what an offer took off, and what is left of it (decision 476).
    const name = localName(locale, i.discount.nameAr, i.discount.nameEn);
    return [
      { ...line, value: formatMoney(i.unitPrice * i.quantity, locale) },
      { key: `offer-${i.id}`, term: t.rich('take.offer.row', { name, b: (chunks) => <bdi>{chunks}</bdi> }), value: signedMoney(-i.discount.amount, locale) },
      { key: `total-${i.id}`, term: t('page.payments.total'), value: total },
    ];
  });
  if (order.vat) rows.push({ key: 'vat', term: t('take.form.vat'), value: formatMoney(vatIncluded(order.total), locale) });
  rows.push(
    { key: 'paid', term: t('page.payments.paid'), value: formatMoney(order.paid, locale) },
    {
      key: 'balance',
      term: <b className="text-ink">{order.deliveredAt && order.balance > 0 ? t('page.payments.owed') : t('page.payments.balance')}</b>,
      value: <span className={`text-base ${order.balance > 0 ? 'text-late' : 'text-good'}`}>{formatMoney(order.balance, locale)}</span>,
    },
  );
  return (
    <>
      <Card>
        <DefinitionList items={rows} />
      </Card>
      <Card title={t('page.payments.table')} titleId="payments-title">
        {order.payments.length ? (
          <CardTable label={t('page.payments.table')}>
            {/* On a phone the date and who took it go under the payment, so that the table fits without scrolling. */}
            <table className="k-table max-wide:min-w-0" aria-labelledby="payments-title">
              <thead>
                <tr>
                  <th scope="col" className="max-wide:hidden">
                    {t('page.payments.date')}
                  </th>
                  <th scope="col">{t('page.payments.kind')}</th>
                  <th scope="col">{t('page.payments.method')}</th>
                  <th scope="col" className="max-wide:hidden">
                    {t('page.payments.by')}
                  </th>
                  <th scope="col" className="n">
                    {t('page.payments.amount')}
                  </th>
                </tr>
              </thead>
              <tbody>
                {order.payments.map((p) => (
                  <tr key={p.id}>
                    <td className="max-wide:hidden">{formatDate(p.at, locale)}</td>
                    <td>
                      {t(`page.payments.kinds.${p.kind}`)} {p.corrected ? <Chip tone="late">{t('page.payments.corrected')}</Chip> : null}
                      <small className="block text-[12.5px] text-muted wide:hidden">
                        {formatDate(p.at, locale)} · <bdi>{localName(locale, p.staffNameAr, p.staffNameEn)}</bdi>
                      </small>
                      {p.note ? (
                        <small className="block text-[12.5px] text-muted">
                          <bdi>{p.note}</bdi>
                        </small>
                      ) : null}
                      {p.correction && p.id !== wrong?.id ? (
                        <Link
                          href={`${here}&fix=${p.id}#fix-payment`}
                          prefetch={false}
                          aria-label={t('page.payments.correctThis', { amount: formatMoney(p.amount, locale) })}
                          className="flex min-h-7 w-fit items-center text-[12.5px] text-info underline underline-offset-[3px] max-wide:min-h-11"
                        >
                          {t('page.payments.correct')}
                        </Link>
                      ) : null}
                    </td>
                    <td>{t(`methods.${p.method}`)}</td>
                    <td className="max-wide:hidden">
                      <bdi>{localName(locale, p.staffNameAr, p.staffNameEn)}</bdi>
                    </td>
                    <td className="n whitespace-nowrap">{p.corrected ? <s className="text-muted">{formatMoney(p.amount, locale)}</s> : formatMoney(p.amount, locale)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </CardTable>
        ) : (
          <p className="m-0 text-muted">{t('page.payments.none')}</p>
        )}
      </Card>
      {wrong?.correction ? (
        <Card id="fix-payment" title={t('page.payments.fix.title')} titleId="fix-payment-title">
          <p className="m-0">
            <span className="text-muted">{t('page.payments.fix.recorded')}:</span>{' '}
            <b>
              {t('page.payments.fix.recordedLine', {
                amount: formatMoney(wrong.amount, locale),
                method: t(`methods.${wrong.method}`),
                date: formatDate(wrong.at, locale),
                name: isolate(localName(locale, wrong.staffNameAr, wrong.staffNameEn)),
              })}
            </b>
          </p>
          {wrong.correction.closedOn ? (
            <Note tone="late" icon="alert">
              {t('page.payments.fix.closed', { date: formatDay(wrong.correction.closedOn, locale) })}
            </Note>
          ) : null}
          <CorrectionForm key={wrong.id} action={correctPaymentAction.bind(null, order.id, wrong.id)} payment={{ amount: wrong.amount, method: wrong.method }} limit={wrong.correction.limit} leave={here} />
        </Card>
      ) : null}
      {order.canTakePayment && !order.cancelledAt && order.balance > 0 ? (
        <Card title={t('page.payments.recordTitle')} titleId="record-payment">
          {/* Made again when the balance changes, so that it never proposes the one before. */}
          <PaymentForm key={order.balance} action={recordPaymentAction.bind(null, order.id)} balance={order.balance} />
        </Card>
      ) : null}
      <InvoiceCard
        order={order}
        issue={order.canEdit ? issueInvoiceAction.bind(null, order.id) : null}
        may={{ setup: canOpen(viewer.role, 'settings'), customers: canOpen(viewer.role, 'customers') }}
      />
    </>
  );
}

/**
 * The order as the customer's link shows it (the prototype's customer view), the link, and every
 * message the shop sent about the order, newest first (rule 12): whoever hands orders over can try
 * a failed one again, or stop one still waiting.
 */
async function CustomerView({ order, viewer, t }: { order: OrderView; viewer: Viewer; t: T }) {
  const [locale, tm, labels] = await Promise.all([getLocale(), getTranslations('customerMessages'), placeholderLabels()]);
  const open = !order.deliveredAt && !order.cancelledAt;
  return (
    <>
      {order.cancelledAt || order.sale ? null : (
        <Card title={t('page.customerView.title')} titleId="customer-view">
          <div className="w-full max-w-[360px] overflow-hidden rounded-[18px] border border-line bg-bg">
            <div className="k-dark flex flex-col bg-bg px-3.5 py-3 text-ink">
              <b dir="auto" className="w-fit max-w-full truncate font-display">
                {localName(locale, viewer.shopNameAr, viewer.shopNameEn)}
              </b>
              <small className="text-muted">{t('number', { number: orderNumber(order.number) })}</small>
            </div>
            <div className="p-3.5">
              <OrderStatus
                compact
                status={{
                  stage: order.stage,
                  delivered: !!order.deliveredAt,
                  delivery: order.delivery,
                  promisedOn: order.promisedOn,
                  late: order.state === 'late',
                  pickupCode: open && order.stage === 'ready' ? order.pickupCode : null,
                  balance: order.balance,
                }}
              />
            </div>
          </div>
          <p className="m-0 text-[12.5px] text-muted">{t('page.customerView.hint')}</p>
        </Card>
      )}
      <CustomerLinkCard
        order={order}
        send={order.canHandOver ? sendReceiptAction.bind(null, order.id) : null}
        stop={order.canHandOver ? stopReceiptAction.bind(null, order.id) : null}
      />
      <Card title={t('page.messages.title')} titleId="order-messages">
        {order.messages.length ? (
          <ol className="m-0 flex list-none flex-col p-0" aria-labelledby="order-messages">
            {order.messages.map((m) => (
              <MessageItem
                key={m.id}
                message={m}
                labels={labels}
                title={tm(`kinds.${m.kind}`)}
                hand={order.canHandOver}
                actions={
                  order.canHandOver && (m.status === 'failed' || (m.status === 'queued' && !m.task)) ? (
                    <ButtonForm
                      action={(m.status === 'failed' ? retryOrderMessageAction : stopOrderMessageAction).bind(null, order.id, m.id)}
                      label={m.status === 'failed' ? tm('outbox.tryAgain') : tm('outbox.dontSend')}
                      variant={m.status === 'failed' ? 'secondary' : 'danger'}
                      small
                    />
                  ) : null
                }
              />
            ))}
          </ol>
        ) : (
          <p className="m-0 text-muted">{t('page.messages.none')}</p>
        )}
      </Card>
    </>
  );
}

/* ---------- timeline ---------- */

const DOT: Record<OrderEventDetail['kind'], string> = {
  created: 'bg-idle',
  created_from_design: 'bg-idle',
  deposit: 'bg-good',
  paid: 'bg-good',
  handed_over: 'bg-good',
  refunded: 'bg-late',
  payment_corrected: 'bg-late',
  promised_changed: 'bg-info',
  fitting_booked: 'bg-info',
  fitting_moved: 'bg-info',
  fitting_cancelled: 'bg-late',
  fitting_done: 'bg-good',
  delivery_changed: 'bg-info',
  cancelled: 'bg-bad',
  invoiced: 'bg-info',
  credited: 'bg-late',
  receipt_sent: 'bg-info',
  receipt_stopped: 'bg-late',
  stage_done: 'bg-good',
  stage_redone: 'bg-good',
  stage_back: 'bg-late',
  rework: 'bg-bad',
  problem: 'bg-late',
  assigned: 'bg-info',
  measurements_changed: 'bg-info',
};

/** Every change on the order, newest first (the prototype's `.tl`). */
function Timeline({ order, locale, t, ts }: { order: OrderView; locale: string; t: T; ts: Awaited<ReturnType<typeof getTranslations<'sale'>>> }) {
  const day = (d: string | null) => (d ? formatDay(d, locale) : '–');
  const moment = (iso: string | null) => (iso ? formatDateTime(new Date(iso), locale) : '–');
  const money = (amount: number | null) => (amount === null ? '–' : formatMoney(amount, locale));
  const method = (m: string | null) => (m ? t(`methods.${m as 'cash'}`) : '–');
  const stage = (s: Stage | null) => (s ? t(`stages.${s}`) : '–');
  const person = (p: { nameAr: string; nameEn: string | null } | null) => (p ? isolate(localName(locale, p.nameAr, p.nameEn)) : null);
  const finished = (d: Extract<OrderEventDetail, { kind: 'stage_done' | 'stage_redone' }>): string => {
    const worker = person(d.worker);
    if (d.stage === 'new') return t('page.timeline.sent_to_cutting');
    if (d.stage === 'qc' && d.kind === 'stage_done') return worker ? t('page.timeline.passed_check_by', { worker }) : t('page.timeline.passed_check');
    return worker ? t(`page.timeline.${d.kind}_by`, { stage: stage(d.stage), worker }) : t(`page.timeline.${d.kind}`, { stage: stage(d.stage) });
  };
  const docNumber = (type: InvoiceType, n: number | null) => isolate(n === null ? '–' : invoiceNumber(type, n));
  const ofPiece = (d: { piece: number | null }, line: string) => (d.piece === null ? line : t('page.timeline.piece', { piece: d.piece, text: line }));
  const text = (d: OrderEventDetail): string => {
    switch (d.kind) {
      case 'created':
        return order.sale ? ts('timeline.sold') : t('page.timeline.created');
      case 'created_from_design':
        return t('page.timeline.created_from_design', { design: isolate(d.design === null ? '–' : designNumber(d.design)), version: d.version ?? '–' });
      case 'deposit':
      case 'paid':
      case 'refunded':
        return t(`page.timeline.${d.kind}`, { amount: money(d.amount), method: method(d.method) });
      case 'payment_corrected': {
        const paid = (m: { amount: number | null; method: string | null }) => isolate(t('page.timeline.money', { amount: money(m.amount), method: method(m.method) }));
        const values = { from: paid(d.from), reason: d.reason ?? '–' };
        return d.to ? t('page.timeline.payment_corrected', { ...values, to: paid(d.to) }) : t('page.timeline.payment_taken_back', values);
      }
      case 'handed_over': {
        const line = t(d.delivery ? 'page.timeline.handed_over_delivery' : 'page.timeline.handed_over');
        return d.owed > 0 ? t('page.timeline.owed', { text: line, amount: money(d.owed) }) : line;
      }
      case 'promised_changed':
        return t('page.timeline.promised_changed', { from: day(d.from), to: day(d.to) });
      case 'fitting_booked':
      case 'fitting_cancelled':
        return t(`page.timeline.${d.kind}`, { at: moment(d.at) });
      case 'fitting_done':
        return t('page.timeline.fitting_done');
      case 'fitting_moved':
        return t('page.timeline.fitting_moved', { from: moment(d.from), to: moment(d.to) });
      case 'delivery_changed':
        return t(d.delivery ? 'page.timeline.delivery_on' : 'page.timeline.delivery_off');
      case 'cancelled':
        return order.sale ? ts('timeline.takenBack', { reason: d.reason ?? '–' }) : t('page.timeline.cancelled', { reason: d.reason ?? '–' });
      case 'invoiced':
        return t(d.invoiceKind === 'standard' ? 'page.timeline.invoiced_standard' : 'page.timeline.invoiced', { number: docNumber('invoice', d.number) });
      case 'credited':
        return t('page.timeline.credited', { number: docNumber('credit_note', d.number), invoice: docNumber('invoice', d.invoice) });
      case 'receipt_sent':
        if (d.message) return t(d.byHand ? 'page.timeline.link_made' : 'page.timeline.link_sent');
        return t(d.delivered ? 'page.timeline.receipt_sent' : 'page.timeline.receipt_failed');
      case 'receipt_stopped':
        return t('page.timeline.receipt_stopped');
      case 'stage_done':
      case 'stage_redone':
        return ofPiece(d, finished(d));
      case 'stage_back':
        return ofPiece(d, t('page.timeline.stage_back', { stage: stage(d.stage) }));
      case 'rework':
      case 'problem':
        return ofPiece(d, t(`page.timeline.${d.kind}`, { stage: stage(d.stage), note: d.note ?? '–' }));
      case 'assigned': {
        const worker = person(d.worker);
        return ofPiece(d, worker ? t('page.timeline.assigned', { stage: stage(d.stage), worker }) : t('page.timeline.unassigned', { stage: stage(d.stage) }));
      }
      case 'measurements_changed':
        return t(d.use ? 'page.timeline.measurements_used' : 'page.timeline.measurements_kept', { date: d.takenAt ? formatDate(new Date(d.takenAt), locale) : '–' });
    }
  };
  return (
    <Card>
      <ul className="relative m-0 flex list-none flex-col p-0 before:absolute before:inset-y-4 before:start-[4px] before:w-0.5 before:bg-(image:--stitch-v)">
        {order.events.map((e) => (
          <li key={e.id} className="flex items-start gap-2.5 py-2">
            <span aria-hidden="true" className={`relative mt-[5px] size-2.5 flex-none rounded-full shadow-[0_0_0_3px_var(--surface)] ${DOT[e.detail.kind]}`} />
            <span className="flex min-w-0 flex-col">
              <b className="font-semibold">{text(e.detail)}</b>
              <small className="text-[12.5px] text-muted">
                {formatDateTime(e.at, locale)}
                {e.staffNameAr ? (
                  <>
                    {' · '}
                    <bdi>{localName(locale, e.staffNameAr, e.staffNameEn)}</bdi>
                  </>
                ) : null}
              </small>
            </span>
          </li>
        ))}
      </ul>
    </Card>
  );
}

/* ---------- changes ---------- */

/** Handed over once every piece is ready, by whoever may (the owner, the front desk, the driver). */
const handsOver = (order: OrderView) => order.canHandOver && order.state === 'ready';

function hasChanges(order: OrderView, open: boolean): boolean {
  return handsOver(order) || (order.canEdit && (open || order.reworkable));
}

/**
 * The handover once the order is ready; what the counter can change while it is open; and
 * making a delivered piece again.
 */
function Changes({ order, open, locale, t }: { order: OrderView; open: boolean; locale: string; t: T }) {
  const booked = order.fitting?.status === 'booked' ? order.fitting : null;
  const delivered = order.items.filter((i) => i.stage === 'done');
  // Ready: its date is past changing, and no fitting is left to book; one still booked can be closed.
  const inWork = order.stage !== 'ready';
  return (
    <aside aria-label={t('page.changes.title')} className="flex min-w-0 flex-col gap-4">
      {handsOver(order) ? (
        <Card title={order.delivery ? t('page.handoverForm.titleDelivery') : t('page.handoverForm.title')} titleId="hand-over">
          <HandOverForm key={order.balance} action={handOverAction.bind(null, order.id)} balance={order.balance} delivery={order.delivery} />
        </Card>
      ) : null}
      {open && order.canEdit ? (
        <>
          {inWork ? (
            <Card title={t('page.changes.promised.title')} titleId="change-promised">
              <PromisedForm action={changePromisedAction.bind(null, order.id)} promisedOn={order.promisedOn} today={order.today} />
            </Card>
          ) : null}
          {inWork || booked ? (
            <Card title={!inWork ? t('page.fitting') : booked ? t('page.changes.fitting.move') : t('page.changes.fitting.book')} titleId="change-fitting">
              {booked ? (
                <p className="m-0">
                  <span className="text-muted">{t('page.fitting')}:</span> <b>{fittingText(order, locale, t)}</b>
                </p>
              ) : null}
              {!inWork ? null : order.promisedOn < order.today ? (
                <p className="m-0 text-[12.5px] text-muted">{t('page.changes.fitting.promisedPassed')}</p>
              ) : (
                <FittingForm
                  action={bookFittingAction.bind(null, order.id)}
                  booked={booked ? { day: riyadhDay(booked.at), time: riyadhTime(booked.at) } : null}
                  suggestedDay={order.fittingDay}
                  today={order.today}
                  promisedOn={order.promisedOn}
                />
              )}
              {booked ? (
                <div className={`flex flex-wrap gap-2 ${inWork ? 'border-t border-line pt-3' : ''}`}>
                  <ButtonForm action={closeFittingAction.bind(null, order.id, 'done')} label={t('page.changes.fitting.markDone')} icon="check" />
                  <ButtonForm action={closeFittingAction.bind(null, order.id, 'cancelled')} label={t('page.changes.fitting.cancel')} icon="x" />
                </div>
              ) : null}
            </Card>
          ) : null}
          <Card title={t('page.changes.delivery.title')} titleId="change-delivery">
            <DeliveryForm action={changeDeliveryAction.bind(null, order.id)} delivery={order.delivery} note={order.deliveryNote} />
          </Card>
          {inWork ? (
            <Card title={t('page.changes.cancel.title')} titleId="change-cancel">
              {order.cancellable ? (
                <>
                  <p className="m-0 text-[12.5px] text-muted">{t('page.changes.cancel.lead')}</p>
                  <CancelForm
                    action={cancelOrderAction.bind(null, order.id)}
                    refund={Math.max(0, order.paid)}
                    invoice={order.invoices.find((i) => i.type === 'invoice' && !i.creditedBy)?.number ?? null}
                  />
                </>
              ) : (
                <p className="m-0 text-[12.5px] text-muted">{t('page.changes.cancel.started')}</p>
              )}
            </Card>
          ) : null}
        </>
      ) : null}
      {order.canEdit && order.reworkable && delivered.length ? (
        <Card title={t('types.rework')} titleId="change-rework">
          {delivered.map((i) => (
            <ButtonLink key={i.id} href={`/orders/new?customer=${order.customer.id}&profile=${order.profile.id}&rework=${i.id}`} variant="secondary" className="self-start">
              <Icon name="plus" size={16} />
              {delivered.length > 1
                ? `${t('page.remake')}: ${t('item', { quantity: i.quantity, name: localName(locale, i.garment.nameAr, i.garment.nameEn) })}`
                : t('page.remake')}
            </ButtonLink>
          ))}
        </Card>
      ) : null}
    </aside>
  );
}
