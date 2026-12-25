'use client';

import { useTranslations } from 'next-intl';
import { useId } from 'react';
import { useActionForm } from '@/components/forms/ActionForm';
import { FieldError, INPUT } from '@/components/forms/CellField';

/** What shorter customers take: up to such a length of the thobe, so many metres. Two fields a row, `upTo:<garment>:0` and `takes:<garment>:0`. */
export function StepFields({ garmentId, steps, rows }: { garmentId: string; steps: readonly { upTo: string; metres: string }[]; rows: number }) {
  const t = useTranslations('stock.fields');
  const { state } = useActionForm();
  const id = useId();
  const error = state.errors?.[`steps:${garmentId}`];
  const field = (name: string, value: string, column: string) => (
    <input
      name={name}
      defaultValue={state.values?.[name] ?? value}
      aria-labelledby={`${id}-${column}`}
      aria-invalid={error ? true : undefined}
      aria-describedby={error ? `${id}-error` : undefined}
      inputMode="decimal"
      dir="ltr"
      autoComplete="off"
      maxLength={8}
      className={INPUT}
    />
  );
  return (
    <div className="flex max-w-[340px] flex-col gap-2">
      <div className="grid grid-cols-2 gap-2 text-xs font-semibold text-muted">
        <span id={`${id}-upTo`}>{t('upTo')}</span>
        <span id={`${id}-takes`}>{t('takes')}</span>
      </div>
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="grid grid-cols-2 gap-2">
          {field(`upTo:${garmentId}:${i}`, steps[i]?.upTo ?? '', 'upTo')}
          {field(`takes:${garmentId}:${i}`, steps[i]?.metres ?? '', 'takes')}
        </div>
      ))}
      <FieldError id={`${id}-error`} error={error} />
    </div>
  );
}
