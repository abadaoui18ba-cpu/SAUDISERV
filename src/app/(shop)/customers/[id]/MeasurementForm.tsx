'use client';

import { useTranslations } from 'next-intl';
import { useId, useMemo, useState } from 'react';
import { ActionForm, FormMessage, useActionForm } from '@/components/forms/ActionForm';
import { SelectField, SubmitButton } from '@/components/forms/fields';
import { useSettled } from '@/components/forms/settled';
import type { FormAction } from '@/components/forms/state';
import type { FigureLabel } from '@/components/thobe/compose';
import { ThobeFigure } from '@/components/thobe/ThobeFigure';
import { Icon } from '@/components/ui/Icon';
import { checkMeasure, FORM_SOURCES, fromMm, MEASURES, measurementWarnings, type Measure, type Measurements, type Unit } from '@/domain/measurements';
import { toLatinDigits } from '@/domain/phone';

export interface ShownSet {
  id: string;
  /** Millimetres */
  values: Measurements;
}

interface Props {
  action: FormAction;
  unit: Unit;
  /** The set on screen: the current one, or an earlier one being looked at. */
  shown: ShownSet | null;
  /** The set before it, for the change beside each value. */
  previous: Measurements | null;
  personName: string;
  /**
   * edit: the current version, to change and save as a new one. view: an earlier version, shown
   * for reference. locked: the role doesn't take measurements.
   */
  mode: 'edit' | 'view' | 'locked';
}

/**
 * The measurement sheet of the prototype: the thobe figure with numbered labels beside the
 * nine numbered fields. The figure and the sanity warnings follow what is typed; saving makes
 * a new version (brief rule 2).
 */
export function MeasurementForm(props: Props) {
  return (
    <ActionForm action={props.action} id="measure" className="flex scroll-mt-4 flex-col gap-4">
      <Sheet {...props} />
    </ActionForm>
  );
}

const round1 = (x: number) => Math.round(x * 10) / 10;

const valuesOf = (set: ShownSet | null, unit: Unit) =>
  Object.fromEntries(MEASURES.map((m) => [m, set ? String(fromMm(set.values[m], unit)) : ''])) as Record<Measure, string>;

function Sheet({ unit, shown, previous, personName, mode }: Props) {
  const t = useTranslations('customers');
  const { state } = useActionForm();
  const id = useId();
  const [typed, setTyped] = useState<Record<Measure, string>>(() => {
    const saved = valuesOf(shown, unit);
    return Object.fromEntries(MEASURES.map((m) => [m, state.values?.[m] ?? saved[m]])) as Record<Measure, string>;
  });
  // A new version on file (this form's save, or a quick check) replaces what the fields show:
  // saving stale fields again would undo it.
  const [basis, setBasis] = useState(shown?.id ?? null);
  if ((shown?.id ?? null) !== basis) {
    setBasis(shown?.id ?? null);
    setTyped(valuesOf(shown, unit));
  }

  // What the figure and the warnings show: typed values that read as measures, else the saved
  // ones. A first set shows each measure as it is typed, not only once all nine are.
  const live = useMemo(() => {
    const values: Partial<Measurements> = {};
    for (const m of MEASURES) {
      const check = checkMeasure(typed[m], unit, shown?.values[m] ?? null, toLatinDigits);
      if (check.ok) values[m] = check.mm;
      else if (shown) values[m] = shown.values[m];
    }
    return values;
  }, [typed, unit, shown]);
  const labels = useMemo<FigureLabel[]>(
    () =>
      MEASURES.flatMap((m, i) => {
        const value = toLatinDigits(typed[m].trim());
        return value ? [{ measure: m, number: i + 1, name: t(`measures.${m}`), value }] : [];
      }),
    [typed, t],
  );
  // The figure's shape and the warnings catch up once typing pauses; the labels show each key.
  const settled = useSettled(live);
  const warnings = measurementWarnings(settled);
  const unitLabel = t(`units.${unit}`);

  return (
    <>
      <input type="hidden" name="unit" value={unit} />
      <input type="hidden" name="basedOn" value={shown?.id ?? ''} />
      <div className="flex flex-wrap items-center gap-5">
        <div className="mx-auto w-full max-w-[300px] flex-[0_1_300px] overflow-hidden rounded-card bg-stage">
          <ThobeFigure measurements={settled} labels={labels} label={t('measurements.figure', { name: personName })} />
        </div>
        <div className="grid min-w-0 flex-[1_1_320px] grid-cols-[repeat(auto-fit,minmax(min(100%,240px),1fr))] gap-x-5 gap-y-2">
          {MEASURES.map((m, i) => {
            const error = state.errors?.[m];
            const change = shown && previous && shown.values[m] !== previous[m] ? round1(fromMm(shown.values[m], unit) - fromMm(previous[m], unit)) : 0;
            const delta = change ? `${change > 0 ? '+' : '−'}${Math.abs(change)}` : '';
            return (
              <div key={m} className="grid grid-cols-[22px_minmax(0,1fr)_76px_34px_40px] items-center gap-2">
                <span aria-hidden="true" className="grid size-[22px] place-items-center rounded-full bg-brand text-[11px] font-bold text-brand-ink">
                  {i + 1}
                </span>
                <label htmlFor={`${id}-${m}`} className="font-semibold">
                  {t(`measures.${m}`)}
                </label>
                <input
                  id={`${id}-${m}`}
                  name={m}
                  inputMode="decimal"
                  autoComplete="off"
                  value={typed[m]}
                  readOnly={mode !== 'edit'}
                  onChange={(e) => {
                    const value = e.currentTarget.value;
                    setTyped((before) => ({ ...before, [m]: value }));
                  }}
                  aria-invalid={error ? true : undefined}
                  aria-describedby={[error ? `${id}-${m}-error` : null, delta ? `${id}-${m}-delta` : null].filter(Boolean).join(' ') || undefined}
                  className="min-h-9 w-full min-w-0 rounded-md border border-line bg-surface px-2 text-end font-semibold text-ink [font-variant-numeric:tabular-nums] read-only:bg-surface-2 aria-invalid:border-bad max-wide:min-h-11 max-wide:text-base"
                />
                <span className="text-xs text-muted">{unitLabel}</span>
                <span className="text-xs font-bold text-late [font-variant-numeric:tabular-nums]">
                  {delta ? (
                    <>
                      <bdi dir="ltr" aria-hidden="true">
                        {delta}
                      </bdi>
                      <span id={`${id}-${m}-delta`} className="sr-only">
                        {t('measurements.delta', { delta: `${delta} ${unitLabel}` })}
                      </span>
                    </>
                  ) : null}
                </span>
                {error ? (
                  <p id={`${id}-${m}-error`} className="col-span-full m-0 text-[12.5px] font-semibold text-bad">
                    {error}
                  </p>
                ) : null}
              </div>
            );
          })}
        </div>
      </div>

      <div aria-live="polite">
        {warnings.length ? (
          <div className="flex gap-2 rounded-lg bg-bad-bg px-3 py-2.5 text-bad">
            <Icon name="spark" size={16} className="mt-0.5 flex-none" />
            <div className="min-w-0">
              <b>{t('warnings.title')}</b>
              {warnings.map((w) => (
                <p key={w} className="m-0 mt-0.5 text-[13px]">
                  {t(`warnings.${w}`)}
                </p>
              ))}
            </div>
          </div>
        ) : null}
      </div>

      {mode === 'edit' ? (
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-end gap-3">
            <SelectField
              name="source"
              label={t('measurements.source')}
              options={FORM_SOURCES.map((s) => ({ value: s, label: t(`sources.${s}`) }))}
              defaultValue="body"
              className="min-w-[200px]"
            />
            <p className="m-0 min-w-[200px] flex-1 text-[12.5px] text-muted">{t('measurements.hint')}</p>
            <SubmitButton>{shown ? t('measurements.save') : t('measurements.saveFirst')}</SubmitButton>
          </div>
          <FormMessage />
        </div>
      ) : mode === 'locked' ? (
        <p className="m-0 text-[12.5px] text-muted">{t('measurements.notAllowed')}</p>
      ) : null}
    </>
  );
}
