import { getLocale, getTranslations } from 'next-intl/server';
import type { ReactNode } from 'react';
import type { FormAction } from '@/components/forms/state';
import { ButtonForm } from '@/components/orders/OrderChanges';
import { Icon } from '@/components/ui/Icon';
import { fromMm, type Unit } from '@/domain/measurements';
import type { MeasureChange, NewerMeasurements } from '@/domain/order-item';
import type { Stage } from '@/domain/order';
import { formatDate } from '@/i18n/format';
import { isolate } from '@/i18n/text';

/** "Chest 106 instead of 104 · Length 149 instead of 148" */
export async function changesLine(changes: readonly MeasureChange[], unit: Unit): Promise<string> {
  const [t, tc] = await Promise.all([getTranslations('orders.remeasured'), getTranslations('customers.measures')]);
  return changes.map((c) => t('change', { measure: tc(c.measure), to: fromMm(c.to, unit), from: fromMm(c.from, unit) })).join(' · ');
}

/**
 * The person was measured again after the order was taken (decision 354): what changed, and whether
 * the order uses it. Shown on the order's page, and on the customer's where the measurements were
 * just saved. Without the actions it only says so.
 */
export async function Remeasured({
  number,
  newer,
  name,
  what,
  stage,
  unit,
  actions,
}: {
  /** The order's number: a person with two open orders has two of these on one page */
  number: number;
  newer: NewerMeasurements;
  name: string;
  /** Which order this is about */
  what: ReactNode;
  /** Where its piece furthest behind is */
  stage: Stage;
  unit: Unit;
  actions: { use: FormAction; keep: FormAction } | null;
}) {
  const [t, to, tc, locale] = await Promise.all([getTranslations('orders.remeasured'), getTranslations('orders.stages'), getTranslations('customers.units'), getLocale()]);
  const id = `remeasured-${number}`;
  return (
    <section aria-labelledby={id} className="flex flex-col gap-2 rounded-card border border-tape bg-late-bg p-3">
      <h2 id={id} className="m-0 flex items-start gap-2 text-sm font-bold text-late">
        <Icon name="alert" size={18} className="mt-0.5 flex-none" />
        <span className="min-w-0">{t('title', { name: isolate(name), date: formatDate(newer.takenAt, locale) })}</span>
      </h2>
      <p className="m-0">{what}</p>
      <p className="m-0">
        <span className="text-muted">{t('changes', { unit: tc(unit) })}:</span> <b className="[font-variant-numeric:tabular-nums]">{await changesLine(newer.changes, unit)}</b>
      </p>
      {newer.started ? <p className="m-0 font-semibold">{t('started', { stage: to(stage) })}</p> : null}
      {actions ? (
        <div className="flex flex-wrap gap-2">
          <ButtonForm action={actions.use} label={t('use')} icon="check" />
          <ButtonForm action={actions.keep} label={t('keep')} />
        </div>
      ) : null}
    </section>
  );
}
