import Link from 'next/link';
import { relDay } from '@/components/orders/text';
import type { Day } from '@/domain/calendar';
import { purchaseNumber } from '@/domain/order';
import type { GoodsComing } from '@/server/modules/registry';
import type { StockT } from './text';

export const PURCHASE_LINK = 'font-bold text-info underline underline-offset-[3px] [font-variant-numeric:tabular-nums]';

/** How much is on its way: metres or a supply's quantity when every order says what it holds, else how many rolls or packs. */
export function comingText(coming: readonly GoodsComing[], quantity: (sum: number) => string, count: (sum: number) => string): string {
  const known = coming.every((c) => c.quantity !== null);
  return known ? quantity(coming.reduce((sum, c) => sum + (c.quantity ?? 0), 0)) : count(coming.reduce((sum, c) => sum + c.count, 0));
}

/** What was ordered and hasn't come, an order for each line; its number leads those who may open it to its page. */
export function ComingList({ coming, text, opens, today, locale, t, to }: { coming: readonly GoodsComing[]; text: (c: GoodsComing) => string; opens: boolean; today: Day; locale: string; t: StockT; to: Parameters<typeof relDay>[0] }) {
  return (
    <ul className="m-0 flex list-none flex-col p-0">
      {coming.map((c) => (
        <li key={c.number} className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 border-b border-line py-2.5 first:pt-0 last:border-b-0 last:pb-0">
          <span className="min-w-0">
            {opens ? (
              <Link href={`/purchasing/orders/${c.number}`} prefetch={false} className={PURCHASE_LINK}>
                <bdi dir="ltr">{purchaseNumber(c.number)}</bdi>
              </Link>
            ) : (
              <bdi dir="ltr" className="font-bold">
                {purchaseNumber(c.number)}
              </bdi>
            )}
            <span className="block text-[12.5px] text-muted">{t(c.expectedOn < today ? 'coming.late' : 'coming.on', { day: relDay(to, c.expectedOn, today, locale) })}</span>
          </span>
          <b className="[font-variant-numeric:tabular-nums]">{text(c)}</b>
        </li>
      ))}
    </ul>
  );
}
