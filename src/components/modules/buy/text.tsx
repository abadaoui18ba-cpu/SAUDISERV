import type { getTranslations } from 'next-intl/server';
import { Chip, type ChipTone } from '@/components/ui/Chip';
import type { SupplyUnit } from '@/domain/amounts';
import type { BillKind } from '@/domain/modules/buy/account';
import { DUE_SOON_DAYS, standingOfBill } from '@/domain/modules/buy/bill';
import type { LineKind, LineUnit, OrderTotals, PurchaseState } from '@/domain/modules/buy/order';
import { formatDate, formatDayMonth, formatMetres, formatMoney } from '@/i18n/format';
import { isolate, localName, ltr } from '@/i18n/text';

export type BuyT = Awaited<ReturnType<typeof getTranslations<'buy'>>>;

/** What a tab of purchasing's page gets. */
export interface TabProps {
  locale: string;
  t: BuyT;
}

type Named = { nameAr: string; nameEn: string | null };

export const nameOf = (x: Named, locale: string): string => isolate(localName(locale, x.nameAr, x.nameEn));

/** "4 rolls", "2 packs". */
export const countText = (t: BuyT, count: number, unit: LineUnit): string => t(`units.${unit}`, { count: Math.abs(count) });

/** What one of them holds: a roll's length, a pack's quantity; null when nobody said. */
export function contentText(t: BuyT, content: number | null, kind: LineKind | 'roll', counted: SupplyUnit | null, locale: string): string | null {
  if (content === null) return null;
  if (kind === 'cloth' || kind === 'roll') return isolate(formatMetres(content, locale));
  return counted ? isolate(t(`counted.${counted}`, { count: new Intl.NumberFormat('en-US', { maximumFractionDigits: 3 }).format(content / 1000) })) : null;
}

/** Where what comes of an order is counted, for its words: the stock, the shelf of a branch, or nowhere. */
export function keptIn(o: { stock: boolean; shelf: boolean; lines: readonly { kind: LineKind }[] }): 'stock' | 'shelf' | null {
  if (o.shelf && !(o.stock && o.lines.some((l) => l.kind === 'cloth' || l.kind === 'supply'))) return 'shelf';
  return o.stock ? 'stock' : null;
}

const NAMED = 2;
/** The first goods of an order in a line: "4 rolls of Toray white, 2 packs of buttons, and 1 more". */
export function whatText(t: BuyT, lines: readonly (Named & { unit: LineUnit; count: number })[], locale: string): string {
  const shown = lines.slice(0, NAMED).map((l) => t('what', { goods: countText(t, l.count, l.unit), name: nameOf(l, locale) }));
  const more = lines.length - shown.length;
  return [...shown, ...(more > 0 ? [t('more', { count: more })] : [])].join(locale === 'en' ? ', ' : '، ');
}

/** What an order comes to with VAT; a dash while nobody knows a price of it. */
export function totalText(t: BuyT, totals: OrderTotals, locale: string): string {
  if (!totals.total && totals.unpriced) return '—';
  return totals.unpriced ? t('atLeast', { amount: isolate(formatMoney(totals.total, locale)) }) : formatMoney(totals.total, locale);
}

const STATE_TONE: Record<PurchaseState, ChipTone> = { draft: 'idle', sent: 'info', part: 'late', done: 'good', cancelled: 'idle' };

export function OrderChip({ state, late, t }: { state: PurchaseState; late: boolean; t: BuyT }) {
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5">
      <Chip tone={STATE_TONE[state]}>{t(`states.${state}`)}</Chip>
      {late ? <Chip tone="bad">{t('late')}</Chip> : null}
    </span>
  );
}

/** Where an invoice stands: paid, late by so many days, or due in so many. A credit note is neither. */
export function BillChip({ bill, today, t }: { bill: { kind: BillKind; dueOn: string; open: number }; today: string; t: BuyT }) {
  if (bill.kind === 'credit') return <Chip tone="info">{t('bills.credit')}</Chip>;
  const at = standingOfBill(bill, today);
  if (at.state === 'paid') return <Chip tone="good">{t('bills.paid')}</Chip>;
  if (at.state === 'late') return <Chip tone="bad">{t('bills.lateBy', { count: at.days })}</Chip>;
  return <Chip tone={at.days <= DUE_SOON_DAYS ? 'late' : 'info'}>{t('bills.dueIn', { count: at.days })}</Chip>;
}

/** "Invoice NW-88417", "Credit note CN-12", or what the shop owed before Khayt. */
export function billTitle(t: BuyT, bill: { kind: string; number: string | null }): string {
  if (bill.kind === 'opening') return t('bills.opening');
  if (bill.number) return t(bill.kind === 'credit' ? 'bill.creditTitle' : 'bill.title', { number: ltr(bill.number) });
  return t(bill.kind === 'credit' ? 'bills.credit' : 'bills.noNumber');
}

export const creditText = (t: BuyT, days: number): string => (days ? t('creditDays', { count: days }) : t('cashTerms'));

/** "20 Dec", with its year once that isn't this one. */
export function shortDay(day: string, today: string, locale: string): string {
  return day.slice(0, 4) === today.slice(0, 4) ? formatDayMonth(day, locale) : formatDate(new Date(`${day}T09:00:00Z`), locale);
}

export const LINK = 'text-inherit underline decoration-line underline-offset-[3px] hover:decoration-ink';
export const NUMBER_LINK = 'font-bold text-info underline underline-offset-[3px] [font-variant-numeric:tabular-nums]';
