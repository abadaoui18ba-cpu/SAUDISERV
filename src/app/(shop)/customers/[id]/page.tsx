import type { Metadata } from 'next';
import { getLocale, getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { ReactNode } from 'react';
import { CustomerList } from '@/components/customers/CustomerList';
import { SaleChip } from '@/components/orders/Sale';
import { itemsLine, relDay, STATE_TONE } from '@/components/orders/text';
import { DesignCard } from '@/components/studio/DesignCard';
import { ContactLinks } from '@/components/customers/ContactLinks';
import { ReachCard } from '@/components/customers/ReachCard';
import { SearchBox } from '@/components/customers/SearchBox';
import { Remeasured } from '@/components/orders/Remeasured';
import { Avatar } from '@/components/ui/Avatar';
import { BackLink } from '@/components/ui/BackLink';
import { buttonClass, ButtonLink } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Chip, type ChipTone } from '@/components/ui/Chip';
import { Icon } from '@/components/ui/Icon';
import { Note } from '@/components/ui/Note';
import { SegLinks } from '@/components/ui/SegLinks';
import { riyadhDay } from '@/domain/calendar';
import { maskedMobile, mobileTail } from '@/domain/customer';
import { fromMm, QUICK_CHECK, UNITS, type Unit } from '@/domain/measurements';
import { opensModule } from '@/domain/modules';
import { orderNumber, parseOrderNumber } from '@/domain/order';
import { can, canDesign, canManageShop, canOpen } from '@/domain/roles';
import { formatDate, formatDateTime, formatMoney, formatMonthYear, riyadhYear } from '@/i18n/format';
import { isolate, localName } from '@/i18n/text';
import { customerAccessLog, getCustomer, searchCustomers, type AccessEntry, type CustomerView, type ProfileView } from '@/server/customers';
import { customerDesigns, type DesignListItem } from '@/server/designs';
import { customerOrders, type CustomerOrders } from '@/server/orders';
import { measurementUnit } from '@/server/preferences';
import { openWithEarlier, type OpenWithEarlier } from '@/server/remeasured';
import { requireSection } from '@/server/viewer';
import { answerMeasurementsAction } from '../../orders/actions';
import { quickCheckAction, saveMeasurementsAction, setUnitAction } from '../actions';
import { MeasurementForm } from './MeasurementForm';
import { QuickCheckForm } from './QuickCheckForm';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('customers'))('title') };
}

type Param = string | string[] | undefined;
type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ q?: Param; p?: Param; set?: Param; created?: Param; added?: Param; checked?: Param; done?: Param; order?: Param }>;
};

const one = (value: Param) => (typeof value === 'string' ? value : '');
type T = Awaited<ReturnType<typeof getTranslations<'customers'>>>;

/** This page with the search, person and version it shows. */
function pageHref(id: string, query: string, profileId?: string, setId?: string): string {
  const params = new URLSearchParams();
  if (query) params.set('q', query);
  if (profileId) params.set('p', profileId);
  if (setId) params.set('set', setId);
  const search = params.toString();
  return `/customers/${id}${search ? `?${search}` : ''}`;
}

/**
 * A customer (the prototype's customers screen): their details and preferences, the people they
 * order for, and each person's measurements on the thobe figure with their history.
 */
export default async function CustomerPage({ params, searchParams }: Props) {
  const viewer = await requireSection('customers');
  const [{ id }, search] = await Promise.all([params, searchParams]);
  const query = one(search.q).trim().slice(0, 100);
  const [customer, list, unit, t, locale] = await Promise.all([
    getCustomer(viewer, id),
    searchCustomers(viewer, query),
    measurementUnit(),
    getTranslations('customers'),
    getLocale(),
  ]);
  if (!customer) notFound();
  // After the view above is logged, so the owner sees their own visit too.
  const [access, designs, orders, earlier, to, tf] = await Promise.all([
    canManageShop(viewer.role) ? customerAccessLog(viewer, customer.id, 10) : null,
    canDesign(viewer.role) ? customerDesigns(viewer, customer.id) : null,
    canOpen(viewer.role, 'orders') ? customerOrders(viewer, customer.id) : null,
    canOpen(viewer.role, 'orders') ? openWithEarlier(viewer, customer.id) : [],
    getTranslations('orders'),
    getTranslations('forms'),
  ]);

  const profile = customer.profiles.find((p) => p.id === one(search.p)) ?? customer.profiles[0] ?? null;
  const flash = flashOf(search, profile, t, to, tf);

  return (
    <>
      <div className="wide:hidden">
        <BackLink href={query ? `/customers?q=${encodeURIComponent(query)}` : '/customers'} label={t('back')} />
      </div>
      <div className="flex flex-wrap items-start gap-4">
        <aside aria-label={t('list.label')} className="flex max-w-[320px] min-w-0 flex-[1_1_250px] flex-col gap-2.5 rounded-card border border-line bg-surface p-1.5 max-wide:hidden">
          <div className="p-1.5 pb-0">
            <SearchBox query={query} narrow />
          </div>
          {list.items.length ? (
            <CustomerList items={list.items} query={query} selectedId={customer.id} />
          ) : (
            <p className="m-0 p-2 text-muted">{t('list.none')}</p>
          )}
        </aside>
        <div className="flex min-w-0 flex-[999_1_480px] flex-col gap-4">
          {flash}
          <CustomerHead customer={customer} locale={locale} t={t} />
          <Card title={t('measurements.title')} titleId="measurements">
            {profile ? (
              <Measurements
                customer={customer}
                profile={profile}
                earlier={earlier.filter((o) => o.profileId === profile.id)}
                query={query}
                setId={one(search.set)}
                unit={unit}
                canMeasure={can(viewer.role, 'measure')}
                takesOrders={can(viewer.role, 'takeOrders')}
                locale={locale}
                t={t}
                to={to}
              />
            ) : (
              <>
                <p className="m-0 text-muted">{t('measurements.noPeople')}</p>
                <ButtonLink href={`/customers/${customer.id}/profiles/new`} variant="primary" size="sm" className="self-start">
                  <Icon name="plus" size={16} />
                  {t('measurements.addPerson')}
                </ButtonLink>
              </>
            )}
          </Card>
          {orders ? <Orders customer={customer} profile={profile} orders={orders} takesOrders={can(viewer.role, 'takeOrders')} locale={locale} /> : null}
          {designs ? <Designs customer={customer} profile={profile} designs={designs} /> : null}
          {customer.reach ? <ReachCard customerId={customer.id} reach={customer.reach} writes={opensModule(viewer.role, 'reach')} /> : null}
          {access ? <Privacy customer={customer} access={access} locale={locale} t={t} /> : null}
        </div>
      </div>
    </>
  );
}

/** What the last step on another page or form said: a new customer, a new person, a quick check, an order's measurements. */
function flashOf(
  search: Awaited<Props['searchParams']>,
  profile: ProfileView | null,
  t: T,
  to: Awaited<ReturnType<typeof getTranslations<'orders'>>>,
  tf: Awaited<ReturnType<typeof getTranslations<'forms'>>>,
): ReactNode {
  const line = (tone: 'good' | 'late', text: string) => (
    <div role="status">
      <Note tone={tone} icon={tone === 'good' ? 'check' : 'alert'}>
        {text}
      </Note>
    </div>
  );
  const created = one(search.created);
  // "Take the measurements now" is done with once they are taken.
  if (created === 'company' || (created === 'person' && !profile?.sets.length)) return line('good', t(created === 'company' ? 'form.createdCompany' : 'form.created'));
  if (one(search.added) === '1' && profile) return line('good', t('profile.created', { name: isolate(profile.name) }));
  const checked = one(search.checked);
  if (checked === 'ok') return line('good', t('quick.saved'));
  if (checked === 'big') return line('late', t('quick.savedBig'));
  const done = one(search.done);
  const order = parseOrderNumber(one(search.order));
  if (order !== null && done === 'remeasured') return line('good', to('remeasured.used', { number: isolate(orderNumber(order)) }));
  if (order !== null && done === 'measuresKept') return line('good', to('remeasured.kept', { number: isolate(orderNumber(order)) }));
  if (done === 'before') return line('late', tf('savedBefore'));
  return null;
}

function CustomerHead({ customer, locale, t }: { customer: CustomerView; locale: string; t: T }) {
  const tail = customer.mobile ? mobileTail(customer.mobile) : null;
  const stats: { term: string; value: ReactNode }[] = [
    { term: t('page.channel'), value: t(`channels.${customer.channel}`) },
    ...(customer.channel === 'receipt' ? [] : [{ term: t('page.language'), value: t(`languages.${customer.language}`) }]),
    {
      term: t('page.consent'),
      value: (
        <>
          {customer.marketingConsent ? t('page.given') : t('page.notGiven')}
          {customer.marketingConsentAt ? (
            <small className="block text-xs font-normal text-muted">{t('page.consentSince', { date: formatDate(customer.marketingConsentAt, locale) })}</small>
          ) : null}
        </>
      ),
    },
  ];
  if (customer.isCompany) {
    stats.push({ term: t('page.vat'), value: customer.vatNumber ? <bdi dir="ltr">{customer.vatNumber}</bdi> : '–' });
    stats.push({ term: t('page.po'), value: customer.poNumber ? <bdi dir="ltr">{customer.poNumber}</bdi> : '–' });
  }

  return (
    <section aria-labelledby="customer-name" className="flex min-w-0 flex-col gap-3 rounded-card border border-line bg-surface p-4">
      <div className="flex flex-wrap items-center gap-3">
        <Avatar name={customer.name} size="lg" />
        <div className="min-w-0 flex-1 basis-[200px]">
          <h2 id="customer-name" className="m-0 flex flex-wrap items-center gap-2 text-[15px] font-bold">
            <span dir="auto">{customer.name}</span>
            {customer.vip ? <Chip tone="tape">VIP</Chip> : null}
            {customer.isCompany ? <Chip tone="info">{t('list.company')}</Chip> : null}
          </h2>
          <p className="m-0 text-muted">
            {tail ? <bdi dir="ltr">{maskedMobile(tail)}</bdi> : t('list.noPhone')} · {localName(locale, customer.homeBranchAr, customer.homeBranchEn)} ·{' '}
            {t('page.since', { date: formatMonthYear(customer.createdAt, locale) })}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {customer.mobile ? <ContactLinks mobile={customer.mobile} /> : null}
          <ButtonLink href={`/customers/${customer.id}/edit`} size="sm">
            <Icon name="edit" size={16} />
            {t('page.edit')}
          </ButtonLink>
        </div>
      </div>
      <dl className="m-0 grid grid-cols-[repeat(auto-fit,minmax(130px,1fr))] gap-px overflow-hidden rounded-lg border border-line bg-line">
        {stats.map((s) => (
          <div key={s.term} className="bg-surface px-3 py-2.5">
            <dt className="text-xs text-muted">{s.term}</dt>
            <dd className="m-0 text-base font-bold [font-variant-numeric:tabular-nums]">{s.value}</dd>
          </div>
        ))}
      </dl>
      {customer.notes ? (
        <Note>
          <span className="sr-only">{t('page.notes')}: </span>
          <span dir="auto" className="whitespace-pre-line">
            {customer.notes}
          </span>
        </Note>
      ) : null}
    </section>
  );
}

function Measurements({
  customer,
  profile,
  earlier,
  query,
  setId,
  unit,
  canMeasure,
  takesOrders,
  locale,
  t,
  to,
}: {
  customer: CustomerView;
  profile: ProfileView;
  /** Their open orders still made from earlier measurements */
  earlier: OpenWithEarlier[];
  query: string;
  setId: string;
  unit: Unit;
  canMeasure: boolean;
  takesOrders: boolean;
  locale: string;
  t: T;
  to: Awaited<ReturnType<typeof getTranslations<'orders'>>>;
}) {
  // The current version, or an earlier one chosen in the history.
  const index = Math.max(0, profile.sets.findIndex((s) => s.id === setId));
  const shown = profile.sets[index] ?? null;
  const previous = profile.sets[index + 1] ?? null;
  const viewing = index > 0 && shown !== null;
  const takenBy = (s: { takenByAr: string; takenByEn: string | null }) => localName(locale, s.takenByAr, s.takenByEn);
  const year = riyadhYear(new Date());
  // "Son, 11 years" as in the prototype, when the birth year is known.
  const relation = (p: ProfileView) =>
    p.birthYear ? t('profile.relationAge', { relation: t(`relations.${p.relation}`), age: Math.max(0, year - p.birthYear) }) : t(`relations.${p.relation}`);

  return (
    <>
      <div className="flex flex-wrap items-center gap-2.5">
        <SegLinks
          label={t('measurements.people')}
          items={customer.profiles.map((p) => ({
            key: p.id,
            href: pageHref(customer.id, query, p.id),
            current: p.id === profile.id,
            label: (
              <>
                <span dir="auto" className="truncate">
                  {p.name}
                </span>
                <i className="text-xs font-medium not-italic opacity-80">{relation(p)}</i>
              </>
            ),
          }))}
        />
        <span className="flex-1" />
        <UnitSwitch unit={unit} t={t} />
      </div>

      <Passport customerId={customer.id} profile={profile} canMeasure={canMeasure} takenBy={takenBy} locale={locale} t={t} />

      {earlier.map((o) => (
        <Remeasured
          key={o.orderId}
          number={o.number}
          newer={o}
          name={profile.name}
          what={to.rich('remeasured.order', {
            link: (chunks) => (
              <Link href={`/orders/${o.number}`} prefetch={false} className="font-bold text-info underline underline-offset-[3px]">
                {chunks}
              </Link>
            ),
            number: isolate(orderNumber(o.number)),
            items: itemsLine(
              to,
              o.items.map((i) => ({ quantity: i.quantity, nameAr: i.garment.nameAr, nameEn: i.garment.nameEn })),
              locale,
            ),
          })}
          stage={o.stage}
          unit={unit}
          actions={
            takesOrders
              ? { use: answerMeasurementsAction.bind(null, 'customer', o.orderId, o.setId, true), keep: answerMeasurementsAction.bind(null, 'customer', o.orderId, o.setId, false) }
              : null
          }
        />
      ))}

      {viewing ? (
        <Note tone="info">
          {t('measurements.viewing', { date: formatDate(shown.takenAt, locale) })}{' '}
          <Link href={pageHref(customer.id, query, profile.id)} scroll={false} className="text-inherit underline underline-offset-4">
            {t('measurements.backToCurrent')}
          </Link>
        </Note>
      ) : null}

      <MeasurementForm
        // A person, a unit or an earlier version starts a fresh form; a save keeps it, with its answer.
        key={`${profile.id}:${unit}:${viewing ? shown.id : 'current'}`}
        action={saveMeasurementsAction.bind(null, customer.id, profile.id)}
        unit={unit}
        shown={shown ? { id: shown.id, values: shown.values } : null}
        previous={previous?.values ?? null}
        personName={profile.name}
        mode={!canMeasure ? 'locked' : viewing ? 'view' : 'edit'}
      />

      <section aria-labelledby="history" className="flex flex-col gap-1">
        <h3 id="history" className="m-0 text-[13px] font-bold text-muted">
          {t('measurements.history')}
        </h3>
        {profile.sets.length ? (
          <ul className="m-0 flex list-none flex-col p-0">
            {profile.sets.map((s, i) => (
              <li key={s.id} className="border-t border-line first:border-t-0">
                <Link
                  href={pageHref(customer.id, query, profile.id, i ? s.id : undefined)}
                  scroll={false}
                  prefetch={false}
                  aria-current={s.id === shown?.id ? 'true' : undefined}
                  className="flex min-h-11 items-center gap-2.5 border-s-[3px] border-transparent px-2 py-2 text-ink no-underline hover:bg-surface-2 aria-[current=true]:border-tape aria-[current=true]:bg-surface-2"
                >
                  <span aria-hidden="true" className={`size-2.5 flex-none rounded-full ${i ? 'bg-idle' : 'bg-good'}`} />
                  <span className="flex min-w-0 flex-1 flex-col">
                    <b className="font-semibold">
                      {i ? t('measurements.earlier') : t('measurements.current')} · {formatDate(s.takenAt, locale)}
                    </b>
                    <small className="text-[12.5px] text-muted">
                      {t('measurements.recordedBy', { name: takenBy(s) })} · {t(`sources.${s.source}`)}
                    </small>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="m-0 text-muted">{t('measurements.none')}</p>
        )}
      </section>

      <div className="flex flex-wrap gap-2.5">
        <ButtonLink href={`/customers/${customer.id}/profiles/${profile.id}`} size="sm">
          <Icon name="edit" size={16} />
          {t('measurements.editPerson', { name: isolate(profile.name) })}
        </ButtonLink>
        <ButtonLink href={`/customers/${customer.id}/profiles/new`} size="sm">
          <Icon name="plus" size={16} />
          {t('measurements.addPerson')}
        </ButtonLink>
      </div>
    </>
  );
}

/** Centimetres or inches, kept on this device. */
function UnitSwitch({ unit, t }: { unit: Unit; t: T }) {
  return (
    <form action={setUnitAction}>
      <div role="group" aria-label={t('units.label')} className="inline-flex gap-0.5 rounded-[22px] bg-idle-bg p-[3px]">
        {UNITS.map((u) => (
          <button
            key={u}
            type="submit"
            name="unit"
            value={u}
            aria-pressed={u === unit}
            className="min-h-[34px] cursor-pointer rounded-full px-3 font-semibold text-muted hover:text-ink aria-pressed:bg-surface aria-pressed:text-ink aria-pressed:shadow-[0_1px_2px_rgba(0,0,0,.12)] max-wide:min-h-11"
          >
            {t(`units.${u}Long`)}
          </button>
        ))}
      </div>
    </form>
  );
}

const PASSPORT: Record<ProfileView['freshness']['state'], { tone: ChipTone; label: 'valid' | 'stale' | 'notMeasured' }> = {
  valid: { tone: 'good', label: 'valid' },
  stale: { tone: 'late', label: 'stale' },
  estimated: { tone: 'bad', label: 'notMeasured' },
  none: { tone: 'bad', label: 'notMeasured' },
};

/**
 * The measurement passport (studio.js): whether the measurements can be used for an order. Out
 * of date after 12 months, 6 for a child; a quick check of three measures brings them back
 * (brief rule 3).
 */
function Passport({
  customerId,
  profile,
  canMeasure,
  takenBy,
  locale,
  t,
}: {
  customerId: string;
  profile: ProfileView;
  canMeasure: boolean;
  takenBy: (s: { takenByAr: string; takenByEn: string | null }) => string;
  locale: string;
  t: T;
}) {
  const state = profile.freshness.state;
  const latest = profile.sets[0];
  const look = PASSPORT[state];
  return (
    <section aria-labelledby="passport" className={`flex flex-col gap-2 rounded-card border bg-surface-2 p-3 ${state === 'stale' ? 'border-tape' : 'border-line'}`}>
      <div className="flex items-center justify-between gap-2">
        <h3 id="passport" className="m-0 text-sm font-bold">
          {t('passport.title')} · <span dir="auto">{profile.name}</span>
        </h3>
        <Chip tone={look.tone}>{t(`passport.${look.label}`)}</Chip>
      </div>
      {state === 'none' || state === 'estimated' || !latest ? (
        <>
          <Note>{t(state === 'estimated' ? 'passport.estimated' : 'passport.none')}</Note>
          {canMeasure ? (
            <a href="#measure" className={buttonClass('primary', 'sm', 'self-start')}>
              {t('passport.takeNow')}
            </a>
          ) : null}
        </>
      ) : (
        <>
          <p className="m-0 text-[12.5px] text-muted">
            {t('passport.version', { date: formatDate(latest.takenAt, locale), name: takenBy(latest), source: t(`sources.${latest.source}`) })}{' '}
            {profile.child ? t('passport.child') : t('passport.adult')}
          </p>
          {state === 'stale' && canMeasure ? (
            <>
              <QuickCheckForm
                action={quickCheckAction.bind(null, customerId, profile.id)}
                values={
                  Object.fromEntries(QUICK_CHECK.measures.map((m) => [m, fromMm(latest.values[m], 'cm')])) as Record<(typeof QUICK_CHECK.measures)[number], number>
                }
              />
              <a href="#measure" className="self-start font-semibold text-ink underline underline-offset-4">
                {t('passport.editAll')}
              </a>
            </>
          ) : null}
        </>
      )}
    </section>
  );
}

/** The customer's designs, and a new one for the person shown above. */
async function Designs({ customer, profile, designs }: { customer: CustomerView; profile: ProfileView | null; designs: DesignListItem[] }) {
  const t = await getTranslations('studio');
  return (
    <Card
      title={t('customer.title')}
      titleId="designs"
      actions={
        profile ? (
          <ButtonLink href={`/studio/new?customer=${customer.id}&profile=${profile.id}`} variant="primary" size="sm">
            <Icon name="plus" size={16} />
            {t('newFor', { name: isolate(profile.name) })}
          </ButtonLink>
        ) : null
      }
    >
      {designs.length ? (
        <ul className="m-0 grid list-none grid-cols-[repeat(auto-fill,minmax(220px,1fr))] gap-2.5 p-0">
          {designs.map((d) => (
            <li key={d.id} className="min-w-0">
              <DesignCard design={d} showCustomer={false} />
            </li>
          ))}
        </ul>
      ) : (
        <p className="m-0 text-muted">{t('customer.none')}</p>
      )}
    </Card>
  );
}

/** The customer's orders, newest first, and a new one for the person shown above. */
async function Orders({
  customer,
  profile,
  orders,
  takesOrders,
  locale,
}: {
  customer: CustomerView;
  profile: ProfileView | null;
  orders: CustomerOrders;
  takesOrders: boolean;
  locale: string;
}) {
  const [t, to] = await Promise.all([getTranslations('customers'), getTranslations('orders')]);
  return (
    <Card
      title={t('orders.title')}
      titleId="orders"
      actions={
        profile && takesOrders ? (
          <ButtonLink href={`/orders/new?customer=${customer.id}&profile=${profile.id}`} variant="primary" size="sm">
            <Icon name="plus" size={16} />
            {t('orders.new', { name: isolate(profile.name) })}
          </ButtonLink>
        ) : null
      }
    >
      {orders.due > 0 ? <p className="m-0 font-semibold">{t('orders.due', { amount: formatMoney(orders.due, locale) })}</p> : null}
      {orders.owed > 0 ? <p className="m-0 font-semibold text-late">{t('orders.owed', { amount: formatMoney(orders.owed, locale) })}</p> : null}
      {orders.items.length ? (
        <ul className="m-0 flex list-none flex-col p-0">
          {orders.items.map((o) => (
            <li key={o.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-line py-2 last:border-b-0">
              <Link href={`/orders/${o.number}`} className="font-bold text-info underline underline-offset-[3px] [font-variant-numeric:tabular-nums]">
                <bdi dir="ltr">{orderNumber(o.number)}</bdi>
              </Link>
              <span className="min-w-0 flex-[1_1_160px]">
                {itemsLine(to, o.items, locale)}
                {o.profileName ? (
                  <small className="text-xs text-muted">
                    {' · '}
                    <bdi>{o.profileName}</bdi>
                  </small>
                ) : null}
              </span>
              {o.counter ? <SaleChip takenBack={o.state === 'cancelled'} /> : <Chip tone={STATE_TONE[o.state]}>{to(`states.${o.state}`)}</Chip>}
              <small className={`text-[12.5px] ${o.state === 'late' ? 'font-semibold text-bad' : 'text-muted'}`}>
                {o.counter ? formatDate(o.createdAt, locale) : to('page.promised', { date: relDay(to, o.promisedOn, today(), locale) })}
              </small>
              {o.balance > 0 ? <small className="text-[12.5px] font-semibold text-late">{t('orders.balance', { amount: formatMoney(o.balance, locale) })}</small> : null}
            </li>
          ))}
        </ul>
      ) : (
        <p className="m-0 text-muted">{t('orders.none')}</p>
      )}
    </Card>
  );
}

const today = () => riyadhDay(new Date());

/** The customer's rights under the PDPL: a copy of their data, deletion, and who opened it. The owner's. */
function Privacy({ customer, access, locale, t }: { customer: CustomerView; access: AccessEntry[]; locale: string; t: T }) {
  return (
    <Card title={t('privacy.title')} titleId="privacy">
      <p className="m-0 text-muted">{t('privacy.lead')}</p>
      <div className="flex flex-wrap gap-2.5">
        {/* A plain link: a download is not prefetched. */}
        <a href={`/customers/${customer.id}/export`} download className={buttonClass('secondary', 'sm')}>
          <Icon name="download" size={16} />
          {t('privacy.export')}
        </a>
        <ButtonLink href={`/customers/${customer.id}/delete`} variant="danger" size="sm">
          {t('privacy.delete')}
        </ButtonLink>
      </div>
      <p className="m-0 text-[12.5px] text-muted">{t('privacy.exportHint')}</p>
      <section aria-labelledby="access" className="flex flex-col gap-1">
        <h3 id="access" className="m-0 text-[13px] font-bold text-muted">
          {t('privacy.access')}
        </h3>
        {access.length ? (
          <ul className="m-0 flex list-none flex-col p-0">
            {access.map((a, i) => (
              <li key={i} className="flex flex-wrap justify-between gap-x-4 gap-y-0.5 border-t border-line py-2 first:border-t-0">
                <span>
                  <b dir="auto" className="font-semibold">
                    {localName(locale, a.staffNameAr, a.staffNameEn)}
                  </b>{' '}
                  <span className="text-muted">· {t(a.action === 'customer.export' ? 'privacy.actions.export' : 'privacy.actions.view')}</span>
                </span>
                <span className="text-muted [font-variant-numeric:tabular-nums]">{formatDateTime(a.at, locale)}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="m-0 text-muted">{t('privacy.accessNone')}</p>
        )}
      </section>
    </Card>
  );
}
