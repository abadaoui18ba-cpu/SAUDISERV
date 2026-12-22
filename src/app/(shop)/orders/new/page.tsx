import type { Metadata } from 'next';
import { getLocale, getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import type { ReactNode } from 'react';
import { NewOrderForm, type NewOrderPiece } from '@/components/orders/NewOrderForm';
import { Tape } from '@/components/orders/Tape';
import { designName } from '@/components/studio/text';
import { lookOf } from '@/components/thobe/spec';
import { ThobeFigure } from '@/components/thobe/ThobeFigure';
import { Avatar } from '@/components/ui/Avatar';
import { BackLink } from '@/components/ui/BackLink';
import { buttonClass, ButtonLink } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Chip, type ChipTone } from '@/components/ui/Chip';
import { Icon } from '@/components/ui/Icon';
import { Note } from '@/components/ui/Note';
import { PageHeader } from '@/components/ui/PageHeader';
import { SegLinks } from '@/components/ui/SegLinks';
import { maskedMobile, mobileTail, newCustomerHref } from '@/domain/customer';
import { designNumber } from '@/domain/design';
import { needsNote, orderNumber, QUANTITY_MAX } from '@/domain/order';
import { can, canOpen } from '@/domain/roles';
import { formatDate, formatMoney } from '@/i18n/format';
import { isolate, localName } from '@/i18n/text';
import { searchCustomers } from '@/server/customers';
import { newOrderContext, type NewOrderContext } from '@/server/orders';
import { requireSection } from '@/server/viewer';
import { createOrderAction, type NewOrderTarget } from '../actions';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('orders'))('new') };
}

type Param = string | string[] | undefined;
type Search = { q?: Param; customer?: Param; profile?: Param; design?: Param; garment?: Param; rework?: Param };
const one = (value: Param) => (typeof value === 'string' ? value : '');
type T = Awaited<ReturnType<typeof getTranslations<'orders'>>>;

const STEPS = ['customer', 'garment', 'price'] as const;

/** This page for a customer and person, and what is being ordered. */
function stepHref(customerId: string, profileId: string, source?: { design?: string; garment?: string; rework?: string }): string {
  const params = new URLSearchParams({ customer: customerId, profile: profileId });
  for (const [k, v] of Object.entries(source ?? {})) if (v) params.set(k, v);
  return `/orders/new?${params.toString()}`;
}

/**
 * A new order, in the prototype wizard's steps: the customer, then the garment (an approved
 * design, another garment or an alteration, or rework of a delivered piece), then the price
 * and date. Fabric is left out: the design carries its cloth (brief section 11).
 */
export default async function NewOrderPage({ searchParams }: { searchParams: Promise<Search> }) {
  const viewer = await requireSection('orders');
  if (!can(viewer.role, 'takeOrders')) redirect('/orders');
  const search = await searchParams;
  const t = await getTranslations('orders');
  const customerId = one(search.customer);

  if (!customerId) return <ChooseCustomer query={one(search.q).trim().slice(0, 100)} t={t} />;

  const [context, locale] = await Promise.all([newOrderContext(viewer, customerId, one(search.profile) || null), getLocale()]);
  if (!context) notFound();

  const design = context.designs.find((d) => d.id === one(search.design)) ?? null;
  const garment = design ? null : (context.garments.find((g) => g.id === one(search.garment)) ?? null);
  const rework = design || garment ? null : (context.rework.find((r) => r.itemId === one(search.rework)) ?? null);
  const step = design || garment || rework ? 2 : 1;

  return (
    <>
      <Header step={step} t={t} />
      <PersonCard context={context} step={step} locale={locale} t={t} />
      {step === 1 ? (
        <ChooseSource context={context} canDesign={canOpen(viewer.role, 'studio')} locale={locale} t={t} />
      ) : (
        <Card title={t(`take.steps.price`)} titleId="price">
          <Chosen context={context} design={design} garment={garment} rework={rework} locale={locale} t={t} />
          <PriceStep context={context} design={design} garment={garment} rework={rework} locale={locale} t={t} />
        </Card>
      )}
    </>
  );
}

function Header({ step, t }: { step: number; t: T }) {
  return (
    <>
      <BackLink href="/orders" label={t('back')} />
      <PageHeader title={t('new')} subtitle={t('take.steps.label', { step: step + 1, count: STEPS.length, name: t(`take.steps.${STEPS[step] ?? 'price'}`) })} />
      <Tape value={(step + 1) / STEPS.length} label={t('take.steps.label', { step: step + 1, count: STEPS.length, name: t(`take.steps.${STEPS[step] ?? 'price'}`) })} />
    </>
  );
}

/* ---------- step 1: the customer ---------- */

async function ChooseCustomer({ query, t }: { query: string; t: T }) {
  const viewer = await requireSection('orders');
  const [found, tc] = await Promise.all([searchCustomers(viewer, query), getTranslations('customers')]);
  // A whole mobile number goes straight to that customer.
  if (found.exactId) redirect(`/orders/new?customer=${found.exactId}`);
  return (
    <>
      <Header step={0} t={t} />
      <Card title={t('take.customer.title')} titleId="customer">
        <p className="m-0 text-muted">{t('take.customer.lead')}</p>
        <form action="/orders/new" method="get" role="search" className="flex min-w-0 gap-2">
          <label className="relative flex min-w-0 flex-1 items-center">
            <span className="sr-only">{tc('search.label')}</span>
            <Icon name="search" className="pointer-events-none absolute start-3 text-muted" />
            <input
              type="search"
              name="q"
              defaultValue={query}
              placeholder={tc('search.placeholder')}
              autoComplete="off"
              enterKeyHint="search"
              maxLength={100}
              autoFocus
              className="min-h-11 w-full min-w-0 rounded-full border border-line bg-surface ps-10 pe-4 text-ink placeholder:text-muted"
            />
          </label>
          <button type="submit" className={buttonClass('secondary')}>
            {tc('search.submit')}
          </button>
        </form>
        <h3 className="m-0 text-[13px] font-bold text-muted">{query ? tc('list.results') : tc('list.recent')}</h3>
        {found.items.length ? (
          <ul className="m-0 grid list-none grid-cols-[repeat(auto-fill,minmax(min(100%,260px),1fr))] gap-1 p-0">
            {found.items.map((c) => (
              <li key={c.id}>
                <Link
                  href={`/orders/new?customer=${c.id}`}
                  prefetch={false}
                  className="flex min-h-12 items-center gap-2.5 rounded-lg px-2 py-2 text-ink no-underline hover:bg-surface-2"
                >
                  <Avatar name={c.name} />
                  <span className="flex min-w-0 flex-1 flex-col">
                    <b className="truncate font-semibold">
                      <bdi>{c.name}</bdi>
                    </b>
                    <small className="text-[12.5px] whitespace-nowrap text-muted">{c.mobileTail ? <bdi dir="ltr">{maskedMobile(c.mobileTail)}</bdi> : tc('list.noPhone')}</small>
                  </span>
                  {c.vip ? <Chip tone="tape">VIP</Chip> : null}
                  <Icon name="next" size={16} className="text-muted rtl:-scale-x-100" />
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="m-0 text-muted">{query ? tc('list.none') : tc('list.empty')}</p>
        )}
        <ButtonLink href={newCustomerHref(query)} size="sm" className="self-start">
          <Icon name="plus" size={16} />
          {t('take.customer.add')}
        </ButtonLink>
      </Card>
    </>
  );
}

/* ---------- the customer and person chosen ---------- */

const PASSPORT: Record<NewOrderContext['person']['freshness']['state'], { tone: ChipTone; label: 'valid' | 'stale' | 'notMeasured' }> = {
  valid: { tone: 'good', label: 'valid' },
  stale: { tone: 'late', label: 'stale' },
  estimated: { tone: 'bad', label: 'notMeasured' },
  none: { tone: 'bad', label: 'notMeasured' },
};

async function PersonCard({ context, step, locale, t }: { context: NewOrderContext; step: number; locale: string; t: T }) {
  const tc = await getTranslations('customers');
  const { person } = context;
  const tail = mobileTail(person.mobile);
  const look = PASSPORT[person.freshness.state];
  return (
    <section aria-labelledby="order-customer" className="flex min-w-0 flex-col gap-3 rounded-card border border-line bg-surface p-4">
      <div className="flex flex-wrap items-center gap-3">
        <Avatar name={person.customerName} />
        <div className="min-w-0 flex-1">
          <h2 id="order-customer" className="m-0 text-[15px] font-bold">
            <bdi>{person.customerName}</bdi>
          </h2>
          <p className="m-0 text-[12.5px] text-muted">{tail ? <bdi dir="ltr">{maskedMobile(tail)}</bdi> : tc('list.noPhone')}</p>
        </div>
        <Link href="/orders/new" className="font-semibold text-ink underline underline-offset-4">
          {t('take.customer.change')}
        </Link>
      </div>
      {context.profiles.length > 1 && step === 1 ? (
        <div className="flex flex-col gap-1">
          <span className="text-xs font-semibold text-muted">{t('take.person.label')}</span>
          <SegLinks
            label={t('take.person.label')}
            items={context.profiles.map((p) => ({
              key: p.id,
              href: stepHref(person.customerId, p.id),
              current: p.id === person.profileId,
              label: (
                <span dir="auto" className="truncate">
                  {p.name}
                </span>
              ),
            }))}
          />
        </div>
      ) : null}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[12.5px] text-muted">
        <span>
          {t('take.person.label')}: <b className="text-ink">{isolate(person.profileName)}</b>
        </span>
        <span>{person.measurements ? t('take.person.latest', { date: formatDate(person.measurements.takenAt, locale) }) : tc('passport.notMeasured')}</span>
        <Chip tone={look.tone}>{tc(`passport.${look.label}`)}</Chip>
      </div>
    </section>
  );
}

/* ---------- step 2: what is ordered ---------- */

async function ChooseSource({ context, canDesign, locale, t }: { context: NewOrderContext; canDesign: boolean; locale: string; t: T }) {
  const [ts, tc] = await Promise.all([getTranslations('studio'), getTranslations('catalog')]);
  const { person } = context;
  const studioHref = `/studio/new?customer=${person.customerId}&profile=${person.profileId}`;
  return (
    <>
      <Card title={t('take.source.designs')} titleId="designs">
        {context.designs.length ? (
          <>
            <p className="m-0 text-muted">{t('take.source.designsLead')}</p>
            <ul className="m-0 grid list-none grid-cols-[repeat(auto-fill,minmax(min(100%,260px),1fr))] gap-2.5 p-0">
              {context.designs.map((d) => (
                <li key={d.id} className="min-w-0">
                  <Link
                    href={stepHref(person.customerId, person.profileId, { design: d.id })}
                    className="flex min-w-0 items-center gap-2.5 rounded-card border border-line bg-surface p-2 pe-3 text-ink no-underline hover:border-ink"
                  >
                    <span className="w-[52px] flex-none overflow-hidden rounded-md bg-stage">
                      <ThobeFigure look={lookOf(d.spec, 'front')} measurements={null} thumb lazy />
                    </span>
                    <span className="flex min-w-0 flex-1 flex-col items-start gap-0.5">
                      <b className="max-w-full truncate text-[13px]">{designName(tc, d.spec)}</b>
                      <small className="text-xs text-muted [font-variant-numeric:tabular-nums]">
                        {ts('numberVersion', { number: isolate(designNumber(d.number)), version: d.version })} · {formatMoney(d.price, locale)}
                      </small>
                      <small className="text-xs text-muted">{t('take.source.workDays', { count: d.workDays })}</small>
                      {d.orderNumbers.length ? (
                        <small className="text-xs text-muted [font-variant-numeric:tabular-nums]">
                          {t('take.source.ordered', { numbers: d.orderNumbers.map(orderNumber).join('، ') })}
                        </small>
                      ) : null}
                    </span>
                    <Icon name="next" size={16} className="flex-none text-muted rtl:-scale-x-100" />
                  </Link>
                </li>
              ))}
            </ul>
          </>
        ) : (
          <p className="m-0 text-muted">{t('take.source.designsNone', { name: isolate(person.profileName) })}</p>
        )}
        {canDesign ? (
          <Note tone="info" icon="studio">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
              <span>{t('take.source.studioHint')}</span>
              <ButtonLink href={studioHref} size="sm" variant="primary">
                {t('take.source.studio')}
              </ButtonLink>
            </div>
          </Note>
        ) : null}
      </Card>

      <Card title={t('take.source.garments')} titleId="garments">
        {context.garments.length ? (
          <>
            <p className="m-0 text-muted">{t('take.source.garmentsLead')}</p>
            <SourceList
              items={context.garments.map((g) => ({
                key: g.id,
                href: stepHref(person.customerId, person.profileId, { garment: g.id }),
                title: localName(locale, g.nameAr, g.nameEn),
                line: `${formatMoney(g.price, locale)} · ${t('take.source.workDays', { count: g.workDays })}`,
                chip: g.kind === 'alteration' ? <Chip tone="info">{t('types.alteration')}</Chip> : null,
              }))}
            />
          </>
        ) : (
          <p className="m-0 text-muted">{t('take.source.garmentsNone')}</p>
        )}
      </Card>

      {context.rework.length ? (
        <Card title={t('take.source.rework')} titleId="rework">
          <p className="m-0 text-muted">{t('take.source.reworkLead')}</p>
          <SourceList
            items={context.rework.map((r) => ({
              key: r.itemId,
              href: stepHref(person.customerId, person.profileId, { rework: r.itemId }),
              title: t('item', { quantity: r.quantity, name: localName(locale, r.garment.nameAr, r.garment.nameEn) }),
              line: [
                t('take.source.reworkPiece', { order: orderNumber(r.orderNumber), date: formatDate(r.orderedAt, locale) }),
                r.design ? ts('numberVersion', { number: isolate(designNumber(r.design.number)), version: r.design.version }) : null,
              ]
                .filter(Boolean)
                .join(' · '),
              chip: null,
            }))}
          />
        </Card>
      ) : null}
    </>
  );
}

function SourceList({ items }: { items: { key: string; href: string; title: string; line: string; chip: ReactNode }[] }) {
  return (
    <ul className="m-0 grid list-none grid-cols-[repeat(auto-fill,minmax(min(100%,260px),1fr))] gap-2.5 p-0">
      {items.map((i) => (
        <li key={i.key} className="min-w-0">
          <Link href={i.href} className="flex min-h-14 min-w-0 items-center gap-2.5 rounded-card border border-line bg-surface px-3 py-2 text-ink no-underline hover:border-ink">
            <span className="flex min-w-0 flex-1 flex-col items-start gap-0.5">
              <span className="flex max-w-full flex-wrap items-center gap-1.5">
                <b className="truncate text-[13px]">
                  <bdi>{i.title}</bdi>
                </b>
                {i.chip}
              </span>
              <small className="text-xs text-muted [font-variant-numeric:tabular-nums]">{i.line}</small>
            </span>
            <Icon name="next" size={16} className="flex-none text-muted rtl:-scale-x-100" />
          </Link>
        </li>
      ))}
    </ul>
  );
}

/* ---------- step 3: price and date ---------- */

type ChosenProps = {
  context: NewOrderContext;
  design: NewOrderContext['designs'][number] | null;
  garment: NewOrderContext['garments'][number] | null;
  rework: NewOrderContext['rework'][number] | null;
  locale: string;
  t: T;
};

/** What was chosen in step 2, with the way back to it. */
async function Chosen({ context, design, garment, rework, locale, t }: ChosenProps) {
  const [ts, tc] = await Promise.all([getTranslations('studio'), getTranslations('catalog')]);
  const back = stepHref(context.person.customerId, context.person.profileId);
  let title: string;
  let line: string;
  let figure: ReactNode = null;
  if (design) {
    title = `${t('take.form.design')} · ${designName(tc, design.spec)}`;
    line = `${ts('numberVersion', { number: isolate(designNumber(design.number)), version: design.version })} · ${formatMoney(design.price, locale)}`;
    figure = (
      <span className="w-[52px] flex-none overflow-hidden rounded-md bg-stage">
        <ThobeFigure look={lookOf(design.spec, 'front')} measurements={null} thumb />
      </span>
    );
  } else if (garment) {
    title = localName(locale, garment.nameAr, garment.nameEn);
    line = `${formatMoney(garment.price, locale)} · ${t('take.source.workDays', { count: garment.workDays })}`;
  } else {
    const r = rework!;
    title = `${t('types.rework')} · ${localName(locale, r.garment.nameAr, r.garment.nameEn)}`;
    line = t('take.source.reworkPiece', { order: orderNumber(r.orderNumber), date: formatDate(r.orderedAt, locale) });
  }
  return (
    <div className="flex flex-wrap items-center gap-2.5 rounded-lg border border-line bg-surface-2 p-2 pe-3">
      {figure}
      <span className="flex min-w-0 flex-1 flex-col">
        <b className="text-[13px]">
          <bdi>{title}</bdi>
        </b>
        <small className="text-xs text-muted [font-variant-numeric:tabular-nums]">{line}</small>
      </span>
      <Link href={back} className="font-semibold text-ink underline underline-offset-4">
        {t('take.source.change')}
      </Link>
    </div>
  );
}

async function PriceStep({ context, design, garment, rework, locale, t }: ChosenProps) {
  const tc = await getTranslations('customers');
  const { person } = context;
  // Made to measure: an approved design or another garment. Alterations and rework are not (rule 3).
  const measured = design !== null || garment?.kind === 'other';
  const state = person.freshness.state;
  if (measured && state !== 'valid') {
    const customerPage = `/customers/${person.customerId}?p=${person.profileId}`;
    return state === 'stale' ? (
      <Note>
        <div className="flex flex-col items-start gap-2">
          <b>{t('take.blocked.stale')}</b>
          <span>{t('take.blocked.staleHint')}</span>
          <ButtonLink href={`${customerPage}#passport`} size="sm" variant="primary" prefetch={false}>
            {t('take.blocked.quickCheck')}
          </ButtonLink>
        </div>
      </Note>
    ) : (
      <Note>
        <div className="flex flex-col items-start gap-2">
          <b>{tc(state === 'estimated' ? 'passport.estimated' : 'passport.none')}</b>
          <ButtonLink href={`${customerPage}#measure`} size="sm" variant="primary" prefetch={false}>
            {tc('passport.takeNow')}
          </ButtonLink>
        </div>
      </Note>
    );
  }
  if (!context.branches.length) return <Note>{t('take.form.noShowroom')}</Note>;

  let target: NewOrderTarget;
  let piece: NewOrderPiece;
  const kind = design ? 'design' : garment ? 'garment' : 'rework';
  const garmentKind = design ? design.garment : garment ? garment.kind : rework!.garment.kind;
  const note = kind === 'rework' ? 'noteRework' : garmentKind === 'alteration' ? 'noteAlteration' : 'note';
  const noteRequired = needsNote(kind, garmentKind);
  if (design) {
    const tcat = await getTranslations('catalog');
    target = { customerId: person.customerId, profileId: person.profileId, source: { kind: 'design', designId: design.id, version: design.version } };
    piece = { note, noteRequired, garmentName: tcat(`garments.${design.garment}`), base: design.price, free: false, workDays: design.workDays, maxQuantity: QUANTITY_MAX };
  } else if (garment) {
    target = { customerId: person.customerId, profileId: person.profileId, source: { kind: 'garment', garmentTypeId: garment.id } };
    piece = { note, noteRequired, garmentName: localName(locale, garment.nameAr, garment.nameEn), base: garment.price, free: false, workDays: garment.workDays, maxQuantity: QUANTITY_MAX };
  } else {
    const r = rework!;
    target = { customerId: person.customerId, profileId: person.profileId, source: { kind: 'rework', itemId: r.itemId } };
    piece = { note, noteRequired, garmentName: localName(locale, r.garment.nameAr, r.garment.nameEn), base: 0, free: true, workDays: r.workDays, maxQuantity: r.left };
  }

  return (
    <NewOrderForm
      // Another person or piece starts a fresh form.
      key={`${person.profileId}:${kind}:${design?.id ?? garment?.id ?? rework?.itemId}`}
      action={createOrderAction.bind(null, target)}
      today={context.today}
      settings={context.settings}
      workload={context.workload}
      vat={context.vat}
      piece={piece}
      addOns={garment ? context.addOns.map((a) => ({ id: a.id, name: localName(locale, a.nameAr, a.nameEn), price: a.price })) : []}
      forWhom={person.profileName === person.customerName ? [person.customerName] : [person.profileName, person.customerName]}
      branches={context.branches.map((b) => ({ id: b.id, name: localName(locale, b.nameAr, b.nameEn) }))}
      branchId={context.branchId}
    />
  );
}
