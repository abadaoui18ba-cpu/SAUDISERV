import { getLocale, getTranslations } from 'next-intl/server';
import type { Day } from '@/domain/calendar';
import type { Stage } from '@/domain/order';
import { formatDay, formatMoney } from '@/i18n/format';

export interface OrderStatusData {
  stage: Stage;
  delivered: boolean;
  /** Taken to the customer by the shop's driver */
  delivery: boolean;
  promisedOn: Day;
  /** Past the promised day and not ready yet (the prototype's isLate) */
  late: boolean;
  /** Only once it is ready to collect (rule 9) */
  pickupCode: string | null;
  balance: number;
}

const STEPS = ['received', 'making', 'ready', 'delivered'] as const;

/** The step the customer sees (the prototype's customer view): received, being made, ready, handed over. */
export function customerStep(stage: Stage, delivered: boolean): 0 | 1 | 2 | 3 {
  if (delivered || stage === 'done') return 3;
  if (stage === 'ready') return 2;
  return stage === 'new' ? 0 : 1;
}

/**
 * Where the order stands, as the customer sees it on their link and the order page shows it:
 * what the shop is doing, the promised day or an apology once it is late, the four steps, the
 * pickup code once it is ready and the balance (rule 9). Never a worker, a note or a cost (rule 11).
 */
export async function OrderStatus({ status, compact = false }: { status: OrderStatusData; compact?: boolean }) {
  const [locale, t] = await Promise.all([getLocale(), getTranslations('receiptLink.status')]);
  const step = customerStep(status.stage, status.delivered);
  const title = (['received', 'making', 'ready', status.delivery ? 'deliveredHome' : 'delivered'] as const)[step];
  const Heading = compact ? 'h3' : 'h1';
  return (
    <section className="flex flex-col gap-3">
      <div className="flex flex-col gap-1">
        <Heading className={`m-0 font-display leading-[1.2] font-semibold ${compact ? 'text-[19px]' : 'k-title text-[28px]'}`}>{t(`titles.${title}`)}</Heading>
        {step < 3 ? <p className={`m-0 text-muted ${compact ? 'text-[12.5px]' : ''}`}>{status.late ? t('late') : t('promised', { date: formatDay(status.promisedOn, locale) })}</p> : null}
      </div>
      <ol className="m-0 grid list-none grid-cols-4 gap-1 p-0" aria-label={t('stepsLabel')}>
        {STEPS.map((s, i) => (
          <li key={s} aria-current={i === step ? 'step' : undefined} className={`flex flex-col gap-1 text-[12px] leading-tight ${i <= step ? 'font-bold text-ink' : 'text-muted'}`}>
            <span aria-hidden="true" className={`block h-[5px] rounded-full ${i <= step ? 'bg-tape' : 'bg-line'}`} />
            {t(`steps.${s}`)}
          </li>
        ))}
      </ol>
      {status.pickupCode && step === 2 ? (
        <p className="m-0 flex flex-col items-center gap-0.5 rounded-[10px] border border-line bg-surface p-2">
          <small className="text-muted">{t('pickupCode')}</small>
          <b dir="ltr" className="ps-[6px] text-[26px] tracking-[6px] [font-variant-numeric:tabular-nums]">
            {status.pickupCode}
          </b>
        </p>
      ) : null}
      {step < 3 ? (
        <p className="m-0 flex items-center justify-between gap-3 rounded-[10px] border border-line bg-surface p-2.5">
          <span>{t('balance')}</span>
          <b className="whitespace-nowrap">{formatMoney(Math.max(0, status.balance), locale)}</b>
        </p>
      ) : null}
    </section>
  );
}
