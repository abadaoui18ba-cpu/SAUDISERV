import type { Metadata } from 'next';
import { getLocale, getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { productionAction } from '@/app/actions/production';
import { relDay, STATE_TONE } from '@/components/orders/text';
import { PieceButton, PieceForm, ProductionForms } from '@/components/production/forms';
import { LoadCard } from '@/components/production/LoadCard';
import { Chip, type ChipTone } from '@/components/ui/Chip';
import { Icon } from '@/components/ui/Icon';
import { PageHeader } from '@/components/ui/PageHeader';
import { orderNumber } from '@/domain/order';
import { canOpen } from '@/domain/roles';
import { isolate, localName } from '@/i18n/text';
import { productionBoard, type Board, type BoardCard, type BoardColumn } from '@/server/production';
import { requireSection } from '@/server/viewer';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('production'))('board.title') };
}

type T = Awaited<ReturnType<typeof getTranslations<'production'>>>;
type OrdersT = Awaited<ReturnType<typeof getTranslations<'orders'>>>;

/** The card's top edge in its order's colour (the prototype's `.kc.bad` and the others). */
const EDGE: Partial<Record<ChipTone, string>> = {
  bad: 'border-t-bad',
  late: 'border-t-late',
  good: 'border-t-good',
  idle: 'border-t-idle',
  info: 'border-t-info',
};

/**
 * Every piece not yet delivered, a column per stage (V.board), most urgent first, and the
 * workers' load against their capacity. Those who assign work move any piece with its arrows; a
 * worker moves their own. Who works each stage is chosen on the order's production tab.
 */
export default async function BoardPage() {
  const viewer = await requireSection('board');
  const [locale, t, to, tr] = await Promise.all([getLocale(), getTranslations('production'), getTranslations('orders'), getTranslations('roles')]);
  const board = await productionBoard(viewer);
  // Workshop workers don't open orders: their cards name the order without a link.
  const links = canOpen(viewer.role, 'orders');

  return (
    <>
      <PageHeader title={t('board.title')} subtitle={t('board.lead')} />
      <ProductionForms action={productionAction}>
        {/* relative: the scrolling box clips what is positioned inside it (the screen-reader counts) */}
        <div
          role="region"
          aria-label={t('board.columns')}
          tabIndex={0}
          className="relative -mx-1 overflow-x-auto px-1 pb-1 max-wide:snap-x max-wide:snap-mandatory max-wide:scroll-px-1"
        >
          <div className="grid auto-cols-[85%] grid-flow-col items-start gap-2.5 wide:min-w-[1500px] wide:auto-cols-auto wide:grid-flow-row wide:grid-cols-[repeat(7,minmax(210px,1fr))]">
            {board.columns.map((column) => (
              <Column key={column.stage} column={column} board={board} links={links} locale={locale} t={t} to={to} />
            ))}
          </div>
        </div>
      </ProductionForms>
      <LoadCard load={board.load} locale={locale} t={t} tr={tr} />
    </>
  );
}

function Column({ column, board, links, locale, t, to }: { column: BoardColumn; board: Board; links: boolean; locale: string; t: T; to: OrdersT }) {
  const id = `stage-${column.stage}`;
  return (
    <section aria-labelledby={id} className="flex min-h-40 min-w-0 snap-start flex-col gap-2 rounded-card border border-line bg-surface-2 p-2">
      <header className="flex items-baseline justify-between gap-2 px-1.5 py-1">
        <h2 id={id} className="m-0 text-sm font-bold">
          {to(`stages.${column.stage}`)}
        </h2>
        <span className="font-bold text-muted [font-variant-numeric:tabular-nums]">
          <span aria-hidden="true">{column.pieces}</span>
          <span className="sr-only">{t('stageCount', { count: column.pieces })}</span>
        </span>
      </header>
      {column.cards.length ? (
        column.cards.map((card) => <Card key={card.itemId} card={card} board={board} links={links} locale={locale} t={t} to={to} />)
      ) : (
        <p className="m-0 px-1.5 pb-1 text-[12.5px] text-muted">{t('board.empty')}</p>
      )}
    </section>
  );
}

/** A piece (the prototype's `.kc`): number, rush, rework, due; who it is for; what and who; the moves. */
function Card({ card: c, board, links, locale, t, to }: { card: BoardCard; board: Board; links: boolean; locale: string; t: T; to: OrdersT }) {
  const number = orderNumber(c.number);
  const said = isolate(number);
  const assignee = c.assignee ? localName(locale, c.assignee.nameAr, c.assignee.nameEn) : null;
  const arrows = board.assigns || c.canAdvance || c.canMoveBack;
  return (
    <article
      aria-labelledby={`piece-${c.itemId}`}
      className={`flex min-w-0 flex-col gap-1 rounded-lg border border-t-[3px] border-line bg-surface p-2.5 shadow-[0_1px_2px_rgba(0,0,0,.05)] ${EDGE[STATE_TONE[c.state]] ?? ''}`}
    >
      <div className="flex flex-wrap items-center gap-1.5">
        {links ? (
          <Link id={`piece-${c.itemId}`} href={`/orders/${c.number}?tab=production`} className="font-bold text-info underline underline-offset-[3px]">
            <bdi dir="ltr">{number}</bdi>
            {c.pieces > 1 ? <span className="font-normal"> · {t('board.piece', { position: c.position })}</span> : null}
          </Link>
        ) : (
          <b id={`piece-${c.itemId}`}>
            <bdi dir="ltr">{number}</bdi>
            {c.pieces > 1 ? <span className="font-normal"> · {t('board.piece', { position: c.position })}</span> : null}
          </b>
        )}
        {c.rush ? <Chip tone="dark">{to('rush')}</Chip> : null}
        {c.reworks ? <Chip tone="bad">{t('board.reworks', { count: c.reworks })}</Chip> : null}
        <span className={`ms-auto text-xs font-semibold ${c.state === 'late' ? 'text-bad' : ''}`}>{relDay(to, c.promisedOn, board.today, locale)}</span>
      </div>
      <b className="min-w-0 truncate">
        <bdi>{c.customerName}</bdi>
        {c.profileName ? (
          <>
            {' · '}
            <bdi>{c.profileName}</bdi>
          </>
        ) : null}
      </b>
      <small className="text-xs text-muted">
        {to('item', { quantity: c.quantity, name: localName(locale, c.garment.nameAr, c.garment.nameEn) })}
        {assignee ? (
          <>
            {' · '}
            <bdi>{assignee.split(' ')[0]}</bdi>
          </>
        ) : null}
      </small>
      {c.sentBack ? (
        <p className="m-0 flex items-start gap-1 text-xs font-semibold text-bad">
          <Icon name="alert" size={14} className="mt-px flex-none" />
          <span className="min-w-0">{t('sentBack', { stage: c.sentBack.stage ? to(`stages.${c.sentBack.stage}`) : '–', note: isolate(c.sentBack.note) })}</span>
        </p>
      ) : null}
      {c.problem ? (
        <p className="m-0 flex items-start gap-1 text-xs font-semibold text-late">
          <Icon name="alert" size={14} className="mt-px flex-none" />
          <span className="min-w-0">{t('board.problem', { note: c.problem })}</span>
        </p>
      ) : null}
      {arrows ? (
        <div className="mt-1 flex justify-end gap-1.5">
          {board.assigns || c.canMoveBack ? (
            <PieceForm itemId={c.itemId} from={c.stage} change="back">
              <PieceButton
                icon="prev"
                label={c.previous ? t('board.back', { number: said, stage: to(`stages.${c.previous}`) }) : t('board.backAny')}
                disabled={!c.canMoveBack}
                className="[&>svg]:rtl:-scale-x-100"
              />
            </PieceForm>
          ) : null}
          {board.assigns || c.canAdvance ? (
            <PieceForm itemId={c.itemId} from={c.stage} change="next">
              <PieceButton
                icon="next"
                label={c.next ? t('board.next', { number: said, stage: to(`stages.${c.next}`) }) : t('board.nextAny')}
                disabled={!c.canAdvance}
                className="[&>svg]:rtl:-scale-x-100"
              />
            </PieceForm>
          ) : null}
        </div>
      ) : null}
    </article>
  );
}
