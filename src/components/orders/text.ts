import type { ChipTone } from '@/components/ui/Chip';
import { daysBetween, type Day } from '@/domain/calendar';
import type { OrderState } from '@/domain/order';
import { formatDay } from '@/i18n/format';
import { localName } from '@/i18n/text';

/**
 * How orders read on every screen, the same on the server and in the browser. `t` reads the
 * `orders` messages (typed translators of that namespace fit).
 */
type OrdersT = (key: never, values?: never) => string;
const say = (t: OrdersT, key: string, values?: Record<string, string | number>) => t(key as never, values as never);

/** The prototype's status chips (status in core.js), and cancelled. */
export const STATE_TONE: Record<OrderState, ChipTone> = {
  cancelled: 'idle',
  delivered: 'idle',
  ready: 'good',
  late: 'bad',
  atRisk: 'late',
  notStarted: 'idle',
  inProduction: 'info',
};

/** The progress tape is red when late and green once ready. */
export function tapeTone(state: OrderState): 'bad' | 'good' | undefined {
  if (state === 'late') return 'bad';
  return state === 'ready' || state === 'delivered' ? 'good' : undefined;
}

/** Today, tomorrow and yesterday by name (rel in core.js), any other day by its date. */
export function relDay(t: OrdersT, day: Day, today: Day, locale: string): string {
  const n = daysBetween(today, day);
  if (n === 0) return say(t, 'days.today');
  if (n === 1) return say(t, 'days.tomorrow');
  if (n === -1) return say(t, 'days.yesterday');
  return formatDay(day, locale);
}

/** "1 × Thobe" for each line of an order (itemLine in views.js). */
export function itemsLine(t: OrdersT, items: readonly { quantity: number; nameAr: string; nameEn: string | null }[], locale: string): string {
  return items.map((i) => say(t, 'item', { quantity: i.quantity, name: localName(locale, i.nameAr, i.nameEn) })).join(' · ');
}
