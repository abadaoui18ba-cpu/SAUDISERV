'use client';

import { useTranslations } from 'next-intl';
import { useId, useMemo, useState } from 'react';
import { ActionForm, FormMessage, useActionForm } from '@/components/forms/ActionForm';
import { useSettled } from '@/components/forms/settled';
import type { FormAction } from '@/components/forms/state';
import type { FigureLabel } from '@/components/thobe/compose';
import { ThobeFigure } from '@/components/thobe/ThobeFigure';
import { Icon } from '@/components/ui/Icon';
import { checkMeasure, fromMm, MEASURE_STEP, MEASURES, measurementWarnings, stepMeasure, type Measure, type Measurements, type Unit } from '@/domain/measurements';
import { toLatinDigits } from '@/domain/phone';
import { TakeFoot } from './TakeFoot';

interface Props {
  action: FormAction;
  unit: Unit;
  /** The latest set on file, if any: the fields start from it. */
  latest: { id: string; values: Measurements } | null;
  /** The latest set is still valid: unchanged, it is only confirmed. */
  valid: boolean;
  /** Where the measurements stand, under the figure */
  hint: string;
  personName: string;
}

/**
 * Step 2 (prototype/mobile.js): the nine measures, each with minus and plus for the half unit
 * while the tape is on the customer, or typed. The figure and the sanity warnings follow; they
 * warn and never stop the save (brief rule 2).
 */
export function MeasureStep(props: Props) {
  return (
    <ActionForm action={props.action} className="flex flex-1 flex-col gap-3">
      <Sheet {...props} />
    </ActionForm>
  );
}

const savedValues = (latest: Props['latest'], unit: Unit) =>
  Object.fromEntries(MEASURES.map((m) => [m, latest ? String(fromMm(latest.values[m], unit)) : ''])) as Record<Measure, string>;

const ROUND = 'grid size-[46px] flex-none cursor-pointer place-items-center rounded-full border border-line bg-surface-2 text-[22px] font-semibold text-ink disabled:cursor-default disabled:opacity-40';

function Sheet({ unit, latest, valid, hint, personName }: Props) {
  const t = useTranslations();
  const { state, pending } = useActionForm();
  const id = useId();
  const [typed, setTyped] = useState<Record<Measure, string>>(() => {
    const saved = savedValues(latest, unit);
    return Object.fromEntries(MEASURES.map((m) => [m, state.values?.[m] ?? saved[m]])) as Record<Measure, string>;
  });

  // Each value as it reads now: millimetres, or null while it isn't a measure.
  const read = useMemo(
    () => Object.fromEntries(MEASURES.map((m) => [m, ((c) => (c.ok ? c.mm : null))(checkMeasure(typed[m], unit, latest?.values[m] ?? null, toLatinDigits))])) as Record<Measure, number | null>,
    [typed, unit, latest],
  );
  // What the figure and the warnings show: each value that reads as a measure, else the saved
  // one; a first set, each measure as it is typed.
  const live = useMemo(() => {
    const values: Partial<Measurements> = {};
    for (const m of MEASURES) {
      const mm = read[m] ?? latest?.values[m];
      if (mm !== undefined) values[m] = mm;
    }
    return values;
  }, [read, latest]);
  const labels = useMemo<FigureLabel[]>(
    () =>
      MEASURES.flatMap((m, i) => {
        const value = toLatinDigits(typed[m].trim());
        return value ? [{ measure: m, number: i + 1, name: t(`customers.measures.${m}`), value }] : [];
      }),
    [typed, t],
  );
  const changedOf = (m: Measure) => !latest || read[m] !== latest.values[m];
  const changed = MEASURES.some(changedOf);
  // The figure's shape and the warnings catch up once typing pauses; the labels show each key.
  const settled = useSettled(live);
  const warnings = measurementWarnings(settled);
  const unitLabel = t(`customers.units.${unit}`);
  const step = (m: Measure, direction: 1 | -1) => {
    const next = stepMeasure(typed[m], direction, unit, toLatinDigits);
    if (next !== null) setTyped((before) => ({ ...before, [m]: next }));
  };

  return (
    <>
      <input type="hidden" name="unit" value={unit} />
      <input type="hidden" name="basedOn" value={latest?.id ?? ''} />
      <div className="k-stage grid place-items-center rounded-card px-[30px] py-1">
        <ThobeFigure measurements={settled} labels={labels} label={t('customers.measurements.figure', { name: personName })} contain className="max-h-[300px]" />
      </div>
      <p className="m-0 text-[13px] text-muted">{hint}</p>

      <div aria-live="polite">
        {warnings.length ? (
          <div className="flex gap-2 rounded-lg bg-bad-bg px-3 py-2.5 text-bad">
            <Icon name="spark" size={16} className="mt-0.5 flex-none" />
            <div className="min-w-0">
              <b>{t('customers.warnings.title')}</b>
              {warnings.map((w) => (
                <p key={w} className="m-0 mt-0.5 text-[13px]">
                  {t(`customers.warnings.${w}`)}
                </p>
              ))}
            </div>
          </div>
        ) : null}
      </div>

      <section aria-labelledby={`${id}-title`} className="rounded-card border border-line bg-surface px-3">
        <h2 id={`${id}-title`} className="m-0 flex justify-between gap-2 border-b border-line py-2 text-xs font-bold text-muted">
          <span>{t('customers.measurements.title')}</span>
          <span>
            {t('customers.units.label')}: {unitLabel}
          </span>
        </h2>
        {MEASURES.map((m, i) => {
          const name = t(`customers.measures.${m}`);
          const error = state.errors?.[m];
          const canStep = stepMeasure(typed[m], 1, unit, toLatinDigits) !== null;
          return (
            <div key={m} className="border-b border-line py-1.5 last:border-b-0">
              <div className="flex min-h-[46px] items-center gap-2.5 font-semibold">
                <span aria-hidden="true" className="grid size-[22px] flex-none place-items-center rounded-full bg-brand text-[11px] font-bold text-brand-ink">
                  {i + 1}
                </span>
                <label htmlFor={`${id}-${m}`} className="min-w-0 flex-1 truncate">
                  {name}
                </label>
                <button
                  type="button"
                  onClick={() => step(m, -1)}
                  disabled={!canStep}
                  aria-label={t('phoneOrder.measure.less', { measure: name, step: MEASURE_STEP, unit: unitLabel })}
                  aria-controls={`${id}-${m}`}
                  className={ROUND}
                >
                  <span aria-hidden="true">−</span>
                </button>
                <input
                  id={`${id}-${m}`}
                  name={m}
                  inputMode="decimal"
                  autoComplete="off"
                  dir="ltr"
                  maxLength={8}
                  value={typed[m]}
                  onChange={(e) => {
                    const value = e.currentTarget.value;
                    setTyped((before) => ({ ...before, [m]: value }));
                  }}
                  aria-invalid={error ? true : undefined}
                  aria-describedby={error ? `${id}-${m}-error` : undefined}
                  className={`min-h-[46px] w-[68px] min-w-0 flex-none rounded-lg border border-line bg-surface px-1 text-center text-xl font-bold [font-variant-numeric:tabular-nums] aria-invalid:border-bad ${changedOf(m) && latest ? 'text-late' : 'text-ink'}`}
                />
                <button
                  type="button"
                  onClick={() => step(m, 1)}
                  disabled={!canStep}
                  aria-label={t('phoneOrder.measure.more', { measure: name, step: MEASURE_STEP, unit: unitLabel })}
                  aria-controls={`${id}-${m}`}
                  className={ROUND}
                >
                  <span aria-hidden="true">+</span>
                </button>
              </div>
              {error ? (
                <p id={`${id}-${m}-error`} className="m-0 pb-1 text-[12.5px] font-semibold text-bad">
                  {error}
                </p>
              ) : null}
            </div>
          );
        })}
      </section>

      <FormMessage />
      <TakeFoot>
        <button type="submit" disabled={pending} aria-busy={pending || undefined} className="k-next">
          {valid && !changed ? t('phoneOrder.measure.confirm') : t('phoneOrder.measure.save')}
        </button>
      </TakeFoot>
    </>
  );
}
