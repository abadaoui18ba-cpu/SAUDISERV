'use client';

import { useTranslations } from 'next-intl';
import { useId, type ReactNode } from 'react';
import { useActionForm } from '@/components/forms/ActionForm';
import { priceInput } from '@/domain/catalog';

const PRICE =
  'min-h-10 w-[6.5rem] rounded-lg border border-line bg-surface px-2.5 text-end text-ink [font-variant-numeric:tabular-nums] placeholder:text-muted aria-invalid:border-bad max-wide:min-h-11 max-wide:text-base';

/**
 * One choice of the catalog: offered or not, and its extra charge when it can have one.
 * A form sent back with an error shows what was typed and ticked.
 */
export function ChoiceRow({
  choice,
  label,
  swatch,
  priced,
  offered,
  extra,
}: {
  /** Catalog key, e.g. "collar.qatari" */
  choice: string;
  label: string;
  /** A colour beside the name */
  swatch?: string;
  priced: boolean;
  offered: boolean;
  /** Halalas */
  extra: number;
}) {
  const t = useTranslations('catalogSetup');
  const { state } = useActionForm();
  const id = useId();
  const sent = state.values;
  const on = sent ? sent[`on:${choice}`] === '1' : offered;
  const typed = sent ? (sent[`price:${choice}`] ?? '') : extra ? priceInput(extra) : '';
  const error = state.errors?.[`price:${choice}`];
  return (
    <div className="flex flex-wrap items-center gap-x-3 border-b border-line py-1 last:border-b-0">
      <label className="flex min-h-11 min-w-0 flex-1 cursor-pointer items-center gap-2.5">
        <input type="checkbox" name="on" value={choice} defaultChecked={on} className="size-[18px] flex-none cursor-pointer accent-[var(--ink)]" />
        {swatch ? <span aria-hidden="true" className="size-4 flex-none rounded-full border border-line" style={{ background: swatch }} /> : null}
        <span className="min-w-0">{label}</span>
      </label>
      {priced ? (
        <input
          name={`price:${choice}`}
          defaultValue={typed}
          inputMode="decimal"
          dir="ltr"
          autoComplete="off"
          placeholder="0"
          aria-label={t('extraLabel', { name: label })}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-error` : undefined}
          className={PRICE}
        />
      ) : null}
      {error ? (
        <p id={`${id}-error`} className="m-0 w-full pb-1.5 text-[12.5px] font-semibold text-bad">
          {error}
        </p>
      ) : null}
    </div>
  );
}

/** A list of choices under its name, with "Extra, SAR" over the prices. */
export function ChoiceList({ legend, priced, children }: { legend: string; priced: boolean; children: ReactNode }) {
  const t = useTranslations('catalogSetup');
  return (
    <fieldset className="m-0 flex min-w-0 flex-col border-0 p-0">
      <legend className="flex w-full items-end gap-3 border-b border-line p-0 pb-1.5">
        <span className="flex-1 font-bold">{legend}</span>
        {priced ? (
          <span aria-hidden="true" className="w-[6.5rem] text-end text-xs font-semibold text-muted">
            {t('extra')}
          </span>
        ) : null}
      </legend>
      {children}
    </fieldset>
  );
}
