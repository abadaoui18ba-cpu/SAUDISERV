'use client';

import { FieldError } from '@/components/forms/CellField';
import { COVER } from '@/components/forms/cover';

/** How it is paid, or given back: `method`. When it is refused the group itself is focused, and says why. */
export function PayBy({ id, legend, methods, value, onChange, error }: { id: string; legend: string; methods: { value: string; label: string }[]; value: string; onChange: (method: string) => void; error?: string }) {
  return (
    <fieldset
      id={id}
      role="radiogroup"
      tabIndex={-1}
      aria-invalid={error ? true : undefined}
      aria-describedby={error ? `${id}-error` : undefined}
      className="m-0 flex min-w-0 scroll-mt-20 flex-col gap-1.5 border-0 p-0"
    >
      <legend className="mb-1 p-0 text-xs font-semibold text-muted">{legend}</legend>
      <div className="flex flex-wrap gap-2">
        {methods.map((m) => (
          <label key={m.value} className="relative inline-flex min-h-11 flex-1 cursor-pointer items-center justify-center rounded-lg border border-line bg-surface px-3 text-center leading-tight font-semibold has-checked:border-ink has-checked:bg-ink has-checked:text-surface">
            <input type="radio" name="method" value={m.value} checked={value === m.value} onChange={() => onChange(m.value)} className={COVER} />
            {m.label}
          </label>
        ))}
      </div>
      <FieldError id={`${id}-error`} error={error} />
    </fieldset>
  );
}
