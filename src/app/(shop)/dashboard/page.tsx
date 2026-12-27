import type { Metadata } from 'next';
import { getLocale, getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { hideChecklistAction } from '@/app/(shop)/settings/actions';
import { AskKhayt } from '@/components/brand/AskKhayt';
import { Pipeline } from '@/components/dashboard/Pipeline';
import { Rows, type Row } from '@/components/dashboard/Rows';
import { SalesChart } from '@/components/dashboard/SalesChart';
import { Suggestions } from '@/components/dashboard/Suggestions';
import { GuideLink } from '@/components/guide/GuideLink';
import { ToSendSection } from '@/components/messages/ToSend';
import { itemsLine, relDay } from '@/components/orders/text';
import { LoadCard } from '@/components/production/LoadCard';
import { TAKE_PATH } from '@/components/shell/nav';
import { DesignCard } from '@/components/studio/DesignCard';
import { buttonClass, ButtonLink } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Chip } from '@/components/ui/Chip';
import { Icon } from '@/components/ui/Icon';
import { Kpi, KpiList } from '@/components/ui/Kpi';
import { PageHeader } from '@/components/ui/PageHeader';
import { overloads, seasonNotice, type AssignedPiece } from '@/domain/dashboard';
import { orderNumber } from '@/domain/order';
import { canAssign, isWorkStage } from '@/domain/production';
import { can, canDesign, canManageShop, canOpen, canTakeOnPhone } from '@/domain/roles';
import { formatDay, formatMoney, formatTime } from '@/i18n/format';
import { isolate, localName } from '@/i18n/text';
import { getDashboard, type Dashboard } from '@/server/dashboard';
import { productionBoard, type Board } from '@/server/production';
import { setupProgress } from '@/server/shops';
import { requireSection, type Viewer } from '@/server/viewer';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('nav.sections'))('dashboard') };
}

type T = Awaited<ReturnType<typeof getTranslations<'dashboard'>>>;
type OrdersT = Awaited<ReturnType<typeof getTranslations<'orders'>>>;

/** Rows shown at most in a list before "N more in the orders". */
const LIST_MAX = 8;

/** The owner's first steps, as the prototype's step cards, until done or put away. */
async function StartHere({ viewer }: { viewer: Viewer }) {
  const progress = await setupProgress(viewer);
  const { addressesDone } = progress;
  const steps = [
    { key: 'profile' as const, done: progress.profileDone, href: '/settings/shop' },
    ...(addressesDone === null ? [] : [{ key: 'addresses' as const, done: addressesDone, href: '/settings/branches' }]),
    { key: 'prices' as const, done: progress.pricesDone, href: '/settings/catalog' },
    { key: 'team' as const, done: progress.people > 1, href: '/settings/team/new' },
    { key: 'workshop' as const, done: progress.workshopDone, href: '/settings/team#tablets' },
    { key: 'order' as const, done: progress.orderDone, href: '/take' },
  ];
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
          <GuideLink says="setUp" chapter="shop" className="self-start" />
        </div>
        <form action={hideChecklistAction}>
          <button type="submit" className={buttonClass('quiet', 'sm')}>
            {t('hide')}
          </button>
        </form>
      </div>
      <ol className="m-0 grid list-none grid-cols-[repeat(auto-fit,minmax(min(100%,240px),1fr))] gap-3 p-0 wide:grid-cols-3">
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

/** "1042 · Faisal Al-Harbi": the order's number and who it is for. */
function orderTitle(o: { number: number; customerName: string; profileName: string | null }) {
  return (
    <>
      <span className="[font-variant-numeric:tabular-nums]">{orderNumber(o.number)}</span> · <bdi>{o.profileName ?? o.customerName}</bdi>
    </>
  );
}

/** A link under a list to the rest of it. */
function More({ href, children }: { href: string; children: string }) {
  return (
    <Link href={href} prefetch={false} className="self-start text-[13px] font-semibold text-info underline underline-offset-[3px]">
      {children}
    </Link>
  );
}

/** The workshop's pieces that someone works now, for the overload rule. */
function assignedPieces(board: Board): AssignedPiece[] {
  return board.columns.flatMap((c) =>
    c.cards.flatMap((card) =>
      isWorkStage(card.stage) && card.assignee
        ? [{ itemId: card.itemId, orderNumber: card.number, stage: card.stage, assigneeId: card.assignee.id, quantity: card.quantity, promisedOn: card.promisedOn }]
        : [],
    ),
  );
}

function AttentionCard({ data, locale, t, to }: { data: Dashboard; locale: string; t: T; to: OrdersT }) {
  const rows: Row[] = data.attention.slice(0, LIST_MAX).map(({ order: o, reason }) => {
    // "Promised yesterday": the day in the middle of a sentence.
    const date = relDay(t, o.promisedOn, data.today, locale);
    const stage = to(`stages.${o.stage}`);
    const detail =
      reason === 'late'
        ? t('attention.late', { date, stage })
        : reason === 'atRisk'
          ? t('attention.atRisk', { date, stage })
          : o.balance > 0
            ? t('attention.uncollected', { amount: formatMoney(o.balance, locale) })
            : t('attention.uncollectedPaid');
    return { key: o.id, href: `/orders/${o.number}`, tone: reason === 'late' ? 'bad' : 'late', title: orderTitle(o), detail };
  });
  const rest = data.attention.length - rows.length;
  return (
    <Card title={t('attention.title')} titleId="attention">
      <Rows rows={rows} label={t('attention.title')} empty={t('attention.none')} />
      {rest > 0 ? <More href="/orders">{t('attention.more', { count: rest })}</More> : null}
    </Card>
  );
}

function FittingsCard({ data, locale, t, to }: { data: Dashboard; locale: string; t: T; to: OrdersT }) {
  const branch = (id: string) => {
    const b = data.branches.find((x) => x.id === id);
    return data.branches.length > 1 && b ? ` · ${localName(locale, b.nameAr, b.nameEn)}` : '';
  };
  const rows: Row[] = (data.fittings ?? []).map((f) => ({
    key: `${f.orderId}:${f.time}`,
    href: `/orders/${f.number}`,
    lead: formatTime(f.time, locale),
    title: <bdi>{f.profileName ?? f.customerName}</bdi>,
    detail: `${orderNumber(f.number)} · ${itemsLine(to, f.items, locale)}${branch(f.branchId)}`,
    end: f.status === 'done' ? <Chip tone="good">{t('fittings.done')}</Chip> : null,
  }));
  return (
    <Card title={t('fittings.title')} titleId="fittings" actions={<More href="/fittings">{t('fittings.all')}</More>}>
      <Rows rows={rows} label={t('fittings.title')} empty={t('fittings.none')} />
    </Card>
  );
}

function ReadyCard({ data, locale, t, to }: { data: Dashboard; locale: string; t: T; to: OrdersT }) {
  const rows: Row[] = data.ready.slice(0, LIST_MAX).map((o) => ({
    key: o.id,
    href: `/orders/${o.number}`,
    tone: 'good',
    title: orderTitle(o),
    detail: itemsLine(to, o.items, locale),
    end:
      o.balance > 0 ? (
        <b className="font-semibold text-late [font-variant-numeric:tabular-nums]">{t('ready.balance', { amount: formatMoney(o.balance, locale) })}</b>
      ) : (
        <span className="text-good">{t('ready.paid')}</span>
      ),
  }));
  const rest = data.ready.length - rows.length;
  return (
    <Card title={t('ready.title')} titleId="ready">
      <Rows rows={rows} label={t('ready.title')} empty={t('ready.none')} />
      {rest > 0 ? <More href="/orders?f=ready">{t('attention.more', { count: rest })}</More> : null}
    </Card>
  );
}

async function DesignsCard({ designs, t }: { designs: NonNullable<Dashboard['designs']>; t: T }) {
  return (
    <Card title={t('designs.title')} titleId="designs" actions={<More href="/studio">{t('designs.all')}</More>}>
      {designs.waiting.length ? (
        <ul aria-labelledby="designs" className="m-0 grid list-none grid-cols-[repeat(auto-fill,minmax(min(100%,210px),1fr))] gap-2 p-0">
          {designs.waiting.map((d) => (
            <li key={d.id} className="min-w-0">
              <DesignCard design={d} />
            </li>
          ))}
        </ul>
      ) : (
        <p className="m-0 text-muted">{t('designs.none')}</p>
      )}
    </Card>
  );
}

export default async function DashboardPage() {
  const viewer = await requireSection('dashboard');
  const [locale, t, to, tp, tr, tn] = await Promise.all([
    getLocale(),
    getTranslations('dashboard'),
    getTranslations('orders'),
    getTranslations('production'),
    getTranslations('roles'),
    getTranslations('nav'),
  ]);
  const data = await getDashboard(viewer);
  const board = canOpen(viewer.role, 'board') ? await productionBoard(viewer) : null;
  const { figures } = data;
  const firstName = localName(locale, viewer.nameAr, viewer.nameEn).trim().split(/\s+/)[0] ?? '';
  const takesOrders = can(viewer.role, 'takeOrders');
  const booked = (data.fittings ?? []).filter((f) => f.status === 'booked');
  const uncollected = data.attention.filter((a) => a.reason === 'uncollected').map((a) => a.order);
  const sales = data.sales;
  const thisWeek = sales?.at(-1)?.amount ?? 0;
  const lastWeek = sales?.at(-2)?.amount ?? 0;

  return (
    <>
      <PageHeader
        title={t(`greeting.${data.greeting}`, { name: isolate(firstName) })}
        subtitle={formatDay(data.today, locale, true)}
        actions={
          takesOrders || data.sells ? (
            <div className="flex flex-wrap gap-2">
              {data.sells ? (
                <ButtonLink href="/products/sell" className={canTakeOnPhone(viewer.role) ? 'max-wide:hidden' : undefined}>
                  <Icon name="store" size={16} />
                  {t('sell')}
                </ButtonLink>
              ) : null}
              {takesOrders ? (
                <ButtonLink href="/orders/new" variant="primary" className={canTakeOnPhone(viewer.role) ? 'max-wide:hidden' : undefined}>
                  <Icon name="plus" size={16} />
                  {tn('newOrder')}
                </ButtonLink>
              ) : null}
            </div>
          ) : null
        }
      />

      {canTakeOnPhone(viewer.role) ? (
        <Link href={TAKE_PATH} prefetch={false} className="k-cta wide:hidden">
          <Icon name="plus" size={22} className="flex-none" />
          <span className="flex min-w-0 flex-col">
            <b className="text-lg">{t('phoneNew.title')}</b>
            <small className="text-[13px] opacity-80">{t('phoneNew.body')}</small>
          </span>
        </Link>
      ) : null}
      {data.sells && canTakeOnPhone(viewer.role) ? (
        <ButtonLink href="/products/sell" className="wide:hidden">
          <Icon name="store" size={18} />
          {t('sell')}
        </ButtonLink>
      ) : null}

      {canManageShop(viewer.role) ? (
        <>
          <AskKhayt shop={localName(locale, viewer.shopNameAr, viewer.shopNameEn)} />
          <StartHere viewer={viewer} />
        </>
      ) : null}

      <KpiList label={t('figures.label')}>
        <Kpi label={t('figures.open')} value={figures.open.orders} sub={t('figures.openSub', { count: figures.open.pieces })} href="/orders" />
        <Kpi
          label={t('figures.dueToday')}
          value={figures.dueToday}
          sub={t('figures.dueTodaySub')}
          tone={figures.dueToday ? 'late' : undefined}
          href="/orders"
        />
        <Kpi label={t('figures.late')} value={figures.late} sub={t('figures.lateSub')} tone={figures.late ? 'bad' : undefined} href="/orders?f=late" />
        <Kpi
          label={t('figures.ready')}
          value={figures.ready.orders}
          sub={figures.ready.toCollect > 0 ? t('figures.readySub', { amount: formatMoney(figures.ready.toCollect, locale) }) : t('figures.readyPaid')}
          tone="good"
          href="/orders?f=ready"
        />
        {data.fittings ? (
          <Kpi
            label={t('figures.fittings')}
            value={booked.length}
            sub={booked.length ? booked.map((f) => formatTime(f.time, locale)).join(' · ') : data.fittings.length ? t('figures.fittingsDone') : t('figures.fittingsNone')}
            href="/fittings"
          />
        ) : null}
        {sales ? (
          <Kpi label={t('figures.sales')} value={formatMoney(thisWeek, locale)} sub={t('figures.salesSub', { amount: formatMoney(lastWeek, locale) })} href="/finance" />
        ) : null}
      </KpiList>

      {data.toSend ? <ToSendSection messages={data.toSend} /> : null}

      {/* An offer needs a provider to send it (decision 342). */}
      <Suggestions
        locale={locale}
        may={{ assign: canAssign(viewer.role), offers: canManageShop(viewer.role) && !data.toSend }}
        data={{
          overloads: board ? overloads(board.load, assignedPieces(board)) : [],
          uncollected: { orders: uncollected.length, toCollect: uncollected.reduce((sum, o) => sum + Math.max(0, o.balance), 0) },
          designs: data.designs,
          failedMessages: data.failedMessages,
          owedInvoices: data.owedInvoices,
          modules: data.modules,
          season: seasonNotice(data.today, data.ramadan),
        }}
      />

      {board ? (
        <Card title={t('pipeline.title')} titleId="pipeline" actions={<More href="/board">{t('pipeline.open')}</More>}>
          <Pipeline stages={board.columns.map((c) => ({ stage: c.stage, pieces: c.pieces }))} />
        </Card>
      ) : null}

      {/* Two by two on a wide screen, in the prototype's order; one column on a phone. */}
      <div className="grid grid-cols-1 items-start gap-4 wide:grid-cols-2">
        <AttentionCard data={data} locale={locale} t={t} to={to} />
        {board ? <LoadCard load={board.load} locale={locale} t={tp} tr={tr} /> : null}
        {sales ? (
          <Card title={t('sales.title')} titleId="sales">
            <p className="m-0 -mt-1.5 text-[12.5px] text-muted">
              {t(data.sells ? 'sales.leadSells' : 'sales.lead')} {data.vat ? t('sales.vat') : null}
            </p>
            <SalesChart weeks={sales} locale={locale} />
          </Card>
        ) : null}
        {data.fittings ? <FittingsCard data={data} locale={locale} t={t} to={to} /> : null}
        {data.designs && canDesign(viewer.role) ? <DesignsCard designs={data.designs} t={t} /> : null}
        <ReadyCard data={data} locale={locale} t={t} to={to} />
      </div>
    </>
  );
}
