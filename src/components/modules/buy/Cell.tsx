'use client';

import { useId, type ReactNode } from 'react';
import { useActionForm } from '@/components/forms/ActionForm';
import { FieldError, INPUT } from '@/components/forms/CellField';
import { COVER, FOCUS } from '@/components/forms/cover';
import { LENGTH_UNITS, type LengthUnit } from '@/domain/amounts';

interface CellProps {
  name: string;
  label: ReactNode;
  value: string;
  onChange: (value: string) => void;
  className?: string;
  /** Read out alone: its place in the row says what it is */
  quiet?: boolean;
  text?: boolean;
  maxLength?: number;
  hint?: ReactNode;
}

/** A field of a row, whose value the page keeps: rows are added, taken out and filled from one another. */
export function Cell({ name, label, value, onChange, className, quiet = false, text = false, maxLength = 12, hint }: CellProps) {
  const { state } = useActionForm();
  const id = useId();
  const error = state.errors?.[name];
  return (
    <div className={`flex min-w-0 flex-col gap-1 ${className ?? ''}`}>
      <label htmlFor={id} className={quiet ? 'sr-only' : 'text-xs font-semibold text-muted'}>
        {label}
      </label>
      <input
        id={id}
        name={name}
        value={value}
        onChange={(e) => onChange(e.currentTarget.value)}
        inputMode={text ? 'text' : 'decimal'}
        dir={text ? 'auto' : 'ltr'}
        autoComplete="off"
        maxLength={maxLength}
        aria-invalid={error ? true : undefined}
        aria-describedby={[error ? `${id}-error` : null, hint ? `${id}-hint` : null].filter(Boolean).join(' ') || undefined}
        className={INPUT}
      />
      {hint ? (
        <p id={`${id}-hint`} className="m-0 text-[12.5px] text-muted">
          {hint}
        </p>
      ) : null}
      <FieldError id={`${id}-error`} error={error} />
    </div>
  );
}

/** A choice of a row, whose value the page keeps. React puts a form's first choice back when it is refused, so it is given as the default. */
export function ChoiceCell({ name, label, value, onChange, className, children }: Omit<CellProps, 'quiet' | 'text' | 'maxLength' | 'hint'> & { children: ReactNode }) {
  const { state } = useActionForm();
  const id = useId();
  const error = state.errors?.[name];
  return (
    <div className={`flex min-w-0 flex-col gap-1 ${className ?? ''}`}>
      <label htmlFor={id} className="text-xs font-semibold text-muted">
        {label}
      </label>
      <select id={id} name={name} defaultValue={value} onChange={(e) => onChange(e.currentTarget.value)} aria-invalid={error ? true : undefined} aria-describedby={error ? `${id}-error` : undefined} className={`${INPUT} cursor-pointer`}>
        {children}
      </select>
      <FieldError id={`${id}-error`} error={error} />
    </div>
  );
}

/** Metres or yards, for the lengths of a form. */
export function LengthSwitch({ value, onChange, legend, labels }: { value: LengthUnit; onChange: (unit: LengthUnit) => void; legend: string; labels: Record<LengthUnit, string> }) {
  return (
    <fieldset className="m-0 flex flex-col gap-1 border-0 p-0">
      <legend className="mb-1 p-0 text-xs font-semibold text-muted">{legend}</legend>
      <div className="inline-flex max-w-full flex-wrap gap-0.5 self-start rounded-[22px] bg-idle-bg p-[3px]">
        {LENGTH_UNITS.map((u) => (
          <label key={u} className={`relative inline-flex min-h-[34px] cursor-pointer items-center rounded-full px-3 font-semibold text-muted has-checked:bg-surface has-checked:text-ink has-checked:shadow-[0_1px_2px_rgba(0,0,0,.12)] max-wide:min-h-11 ${FOCUS}`}>
            <input type="radio" name="lengths" value={u} checked={value === u} onChange={() => onChange(u)} className={COVER} />
            {labels[u]}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
