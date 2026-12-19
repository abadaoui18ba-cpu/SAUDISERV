'use client';

import type { ReactNode } from 'react';

/** The radio itself, invisible over its whole pill or swatch: the pill is what shows, the radio what is clicked. */
export const COVER = 'absolute inset-0 m-0 size-full cursor-pointer appearance-none rounded-full opacity-0';

/** A keyboard focus ring on the label of a hidden radio. */
export const FOCUS = 'has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-tape has-[:focus-visible]:outline-dashed';

/** A group of choices (the prototype's `.stg`): a small title and its choices. */
export function ChoiceGroup({ title, error, errorId, children }: { title: ReactNode; error?: string; errorId?: string; children: ReactNode }) {
  return (
    <fieldset aria-invalid={error ? true : undefined} aria-describedby={error ? errorId : undefined} className="m-0 flex min-w-0 flex-col gap-2 border-0 p-0">
      <legend className="mb-2 p-0 text-xs font-bold text-muted">{title}</legend>
      {children}
      {error ? (
        <p id={errorId} className="m-0 text-[12.5px] font-semibold text-bad">
          {error}
        </p>
      ) : null}
    </fieldset>
  );
}

/** A choice as a pill (`.ck`), its extra charge beside it; filled in ink when chosen. */
export function Pill({
  name,
  value,
  checked,
  onChange,
  extra,
  extraLabel,
  marked,
  children,
}: {
  name: string;
  value: string;
  checked: boolean;
  onChange: () => void;
  extra?: string;
  /** The extra charge read out in full. */
  extraLabel?: string;
  /** Shown after the name, e.g. that the shop no longer offers it. */
  marked?: string;
  children: ReactNode;
}) {
  return (
    <label
      className={`group relative inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-full border border-line bg-surface px-3 text-[13px] font-semibold text-ink hover:border-ink has-checked:border-ink has-checked:bg-ink has-checked:text-bg max-wide:min-h-11 ${FOCUS}`}
    >
      <input type="radio" name={name} value={value} checked={checked} onChange={onChange} className={COVER} />
      <span>{children}</span>
      {extra ? (
        <i className="font-medium text-muted not-italic group-has-checked:text-inherit">
          <span aria-hidden="true">
            <bdi dir="ltr">{extra}</bdi>
          </span>
          {extraLabel ? <span className="sr-only">{extraLabel}</span> : null}
        </i>
      ) : null}
      {marked ? <i className="text-xs font-medium text-bad not-italic group-has-checked:text-inherit">({marked})</i> : null}
    </label>
  );
}

/** A preset (not a field): applies several choices at once; pressed while the design still matches it. */
export function PresetButton({ pressed, onClick, children }: { pressed: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      onClick={onClick}
      className="inline-flex min-h-9 cursor-pointer items-center rounded-full border border-line bg-surface px-3 text-[13px] font-semibold text-ink hover:border-ink aria-pressed:border-ink aria-pressed:bg-ink aria-pressed:text-bg max-wide:min-h-11"
    >
      {children}
    </button>
  );
}

/** A colour swatch (`.cs`): a round radio filled with the colour, ringed when chosen. */
export function Swatch({
  name,
  value,
  hex,
  label,
  checked,
  onChange,
  marked,
}: {
  name: string;
  value: string;
  hex: string;
  /** Its name and code, for screen readers and the tooltip. */
  label: string;
  checked: boolean;
  onChange: () => void;
  marked?: string;
}) {
  return (
    <label
      title={`${label} · ${hex}`}
      className="relative block size-10 cursor-pointer rounded-full border border-line has-checked:shadow-[0_0_0_2px_var(--surface),0_0_0_5px_var(--ink)] has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-[7px] has-[:focus-visible]:outline-tape has-[:focus-visible]:outline-dashed"
      style={{ background: hex }}
    >
      <input type="radio" name={name} value={value} checked={checked} onChange={onChange} aria-label={marked ? `${label} (${marked})` : label} className={COVER} />
      {marked ? <span aria-hidden="true" className="absolute -end-1 -top-1 size-3 rounded-full border-2 border-surface bg-bad" /> : null}
    </label>
  );
}
