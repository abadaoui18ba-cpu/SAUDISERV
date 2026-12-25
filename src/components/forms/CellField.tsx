'use client';

import { useId } from 'react';
import { useActionForm } from '@/components/forms/ActionForm';

export const INPUT = 'min-h-10 w-full rounded-lg border border-line bg-surface px-2.5 text-ink placeholder:text-muted aria-invalid:border-bad max-wide:min-h-11 max-wide:text-base';

/** What the server said about a field. */
export function FieldError({ id, error }: { id: string; error?: string }) {
  return error ? (
    <p id={id} className="m-0 text-[12.5px] font-semibold text-bad">
      {error}
    </p>
  ) : null;
}

/** A figure typed in a list of them: the row says what it is, so its label is only read out. */
export function CellField({ name, label }: { name: string; label: string }) {
  const { state } = useActionForm();
  const id = useId();
  const error = state.errors?.[name];
  return (
    <span className="flex flex-col gap-1">
      <input
        name={name}
        defaultValue={state.values?.[name] ?? ''}
        aria-label={label}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? id : undefined}
        inputMode="decimal"
        dir="ltr"
        autoComplete="off"
        maxLength={12}
        className={`${INPUT} w-[110px]`}
      />
      <FieldError id={id} error={error} />
    </span>
  );
}
