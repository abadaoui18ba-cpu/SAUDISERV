'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useId, useState } from 'react';
import { useActionForm } from '@/components/forms/ActionForm';
import { FieldError, INPUT } from '@/components/forms/CellField';
import { Button, iconButtonClass } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import { metresInput } from '@/domain/amounts';
import { ROLLS_A_CUT, type FromRoll } from '@/domain/modules/stock/said';
import { formatMetres } from '@/i18n/format';

export interface RollChoice {
  number: number;
  lot: string | null;
  /** Centimetres on it, with what this cut would give back to it */
  cm: number;
  /** Its cloth, when the rolls are of several */
  cloth: string | null;
}

interface Row {
  key: number;
  roll: string;
  metres: string;
}

/** Which rolls an order was cut from, and how much of each: `roll:0`, `metres:0`, and so on. */
export function RollRows({ rolls, initial }: { rolls: readonly RollChoice[]; initial: readonly FromRoll[] }) {
  const t = useTranslations('stock.fields');
  const locale = useLocale();
  const { state } = useActionForm();
  const id = useId();
  // A form sent back starts from what was typed.
  const [rows, setRows] = useState<Row[]>(() => {
    const sent = state.values;
    const typed = sent ? Array.from({ length: ROLLS_A_CUT }, (_, i) => ({ key: i, roll: sent[`roll:${i}`] ?? '', metres: sent[`metres:${i}`] ?? '' })).filter((r) => `roll:${r.key}` in sent) : [];
    if (typed.length) return typed;
    return initial.length ? initial.map((r, i) => ({ key: i, roll: String(r.number), metres: metresInput(r.cm) })) : [{ key: 0, roll: '', metres: '' }];
  });
  const set = (key: number, change: Partial<Row>) => setRows((all) => all.map((r) => (r.key === key ? { ...r, ...change } : r)));
  // What is on it first: a narrow box cuts the end off.
  const option = (r: RollChoice) => [t('rollOption', { number: r.number }), t('leftOption', { metres: formatMetres(r.cm, locale) }), r.lot ? t('lotOption', { lot: r.lot }) : null, r.cloth].filter(Boolean).join(' · ');
  return (
    <div className="flex flex-col gap-3">
      {rows.map((row, i) => {
        const errors = { roll: state.errors?.[`roll:${i}`], metres: state.errors?.[`metres:${i}`] };
        return (
          <div key={row.key} className="flex flex-wrap items-start gap-2">
            <div className="flex min-w-0 flex-[1_1_230px] flex-col gap-1">
              <label htmlFor={`${id}-roll-${row.key}`} className="text-xs font-semibold text-muted">
                {t('roll')}
              </label>
              <select
                id={`${id}-roll-${row.key}`}
                name={`roll:${i}`}
                defaultValue={row.roll}
                onChange={(e) => set(row.key, { roll: e.currentTarget.value })}
                aria-invalid={errors.roll ? true : undefined}
                aria-describedby={errors.roll ? `${id}-roll-error-${row.key}` : undefined}
                className={`${INPUT} cursor-pointer`}
              >
                <option value="">{t('chooseRoll')}</option>
                {rolls.map((r) => (
                  <option key={r.number} value={r.number}>
                    {option(r)}
                  </option>
                ))}
              </select>
              <FieldError id={`${id}-roll-error-${row.key}`} error={errors.roll} />
            </div>
            <div className="flex w-[120px] flex-col gap-1">
              <label htmlFor={`${id}-metres-${row.key}`} className="text-xs font-semibold text-muted">
                {t('cutMetres')}
              </label>
              <input
                id={`${id}-metres-${row.key}`}
                name={`metres:${i}`}
                value={row.metres}
                onChange={(e) => set(row.key, { metres: e.currentTarget.value })}
                inputMode="decimal"
                dir="ltr"
                autoComplete="off"
                maxLength={8}
                aria-invalid={errors.metres ? true : undefined}
                aria-describedby={errors.metres ? `${id}-metres-error-${row.key}` : undefined}
                className={INPUT}
              />
              <FieldError id={`${id}-metres-error-${row.key}`} error={errors.metres} />
            </div>
            {rows.length > 1 ? (
              <button type="button" onClick={() => setRows((all) => all.filter((r) => r.key !== row.key))} aria-label={t('removeRow')} title={t('removeRow')} className={iconButtonClass('quiet', 'mt-6')}>
                <Icon name="x" size={16} />
              </button>
            ) : null}
          </div>
        );
      })}
      {rows.length < ROLLS_A_CUT && rolls.length > 1 ? (
        <Button variant="quiet" size="sm" className="self-start" onClick={() => setRows((all) => [...all, { key: Math.max(...all.map((r) => r.key)) + 1, roll: '', metres: '' }])}>
          <Icon name="plus" size={16} />
          {t('anotherRoll')}
        </Button>
      ) : null}
    </div>
  );
}
