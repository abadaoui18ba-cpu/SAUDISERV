'use client';

import { useTranslations } from 'next-intl';
import { useId, useState, type KeyboardEvent } from 'react';
import { useActionForm } from '@/components/forms/ActionForm';
import { FieldError, INPUT } from '@/components/forms/CellField';
import { Button, iconButtonClass } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import { CODE_MAX, SIZE_LABEL_MAX, SIZES_MAX } from '@/domain/modules/retail/item';

export interface SizeRow {
  id: string | null;
  label: string;
  code: string;
  active: boolean;
}

/**
 * An item's sizes, each with its barcode: `size:0`, `label:0`, `code:0`, `active:0`. One that was saved is stopped, never
 * taken out: what was sold of it says so. A scanner types a barcode in place of the one that was there, and presses Enter,
 * which goes on to the next size's instead of sending the form.
 */
export function SizeFields({ sizes }: { sizes: SizeRow[] }) {
  const t = useTranslations('retail.fields');
  const { state } = useActionForm();
  const id = useId();
  const sent = state.values;
  const [rows, setRows] = useState<(SizeRow & { key: number })[]>(() => {
    if (!sent) return sizes.map((s, key) => ({ ...s, key }));
    return Array.from({ length: SIZES_MAX * 2 }, (_, i) => i).filter((i) => `size:${i}` in sent).map((i) => {
      const sizeId = sent[`size:${i}`] || null;
      return { key: i, id: sizeId, label: sent[`label:${i}`] ?? '', code: sent[`code:${i}`] ?? '', active: sent[`active:${i}`] === 'on' };
    });
  });
  const change = (key: number, what: Partial<SizeRow>) => setRows((all) => all.map((r) => (r.key === key ? { ...r, ...what } : r)));
  const next = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    const codes = [...(e.currentTarget.form?.querySelectorAll<HTMLInputElement>('input[data-code]') ?? [])];
    codes[codes.indexOf(e.currentTarget) + 1]?.focus();
  };
  return (
    <div className="flex flex-col gap-3">
      <ul className="m-0 flex list-none flex-col gap-3 p-0">
        {rows.map((r, i) => {
          const at = (f: string) => `${f}:${r.key}`, labelError = state.errors?.[at('label')], codeError = state.errors?.[at('code')], what = r.label.trim() || String(i + 1);
          return (
            <li key={r.key} className="flex flex-wrap items-end gap-3 rounded-lg border border-line p-3">
              <input type="hidden" name={at('size')} value={r.id ?? ''} />
              <div className="flex min-w-0 flex-[1_1_120px] flex-col gap-1">
                <label htmlFor={`${id}-label-${r.key}`} className="text-xs font-semibold text-muted">{t('size')}</label>
                <input id={`${id}-label-${r.key}`} name={at('label')} value={r.label} onChange={(e) => change(r.key, { label: e.currentTarget.value })} autoComplete="off" maxLength={SIZE_LABEL_MAX} aria-invalid={labelError ? true : undefined} aria-describedby={`${id}-label-${r.key}-e`} className={INPUT} />
                <FieldError id={`${id}-label-${r.key}-e`} error={labelError} />
              </div>
              <div className="flex min-w-0 flex-[2_1_180px] flex-col gap-1">
                <label htmlFor={`${id}-code-${r.key}`} className="text-xs font-semibold text-muted">{t('code')}</label>
                <input id={`${id}-code-${r.key}`} data-code="" name={at('code')} value={r.code} onChange={(e) => change(r.key, { code: e.currentTarget.value })} onKeyDown={next} onFocus={(e) => e.currentTarget.select()} dir="ltr" autoComplete="off" maxLength={CODE_MAX} aria-invalid={codeError ? true : undefined} aria-describedby={`${id}-code-${r.key}-e`} className={INPUT} />
                <FieldError id={`${id}-code-${r.key}-e`} error={codeError} />
              </div>
              <label className="flex min-h-10 cursor-pointer items-center gap-2 font-semibold max-wide:min-h-11">
                <input type="checkbox" name={at('active')} checked={r.active} onChange={(e) => change(r.key, { active: e.currentTarget.checked })} className="size-[18px] flex-none cursor-pointer accent-[var(--ink)]" />
                {t(r.active ? 'sizeSold' : 'sizeStopped')}
              </label>
              {r.id !== null ? null : (
                <button type="button" onClick={() => setRows((all) => all.filter((x) => x.key !== r.key))} aria-label={t('removeSize', { size: what })} className={iconButtonClass('quiet')}><Icon name="x" size={16} /></button>
              )}
            </li>
          );
        })}
      </ul>
      <FieldError id={`${id}-sizes-error`} error={state.errors?.sizes} />
      {rows.length < SIZES_MAX ? (
        <Button onClick={() => setRows((all) => [...all, { key: Math.max(-1, ...all.map((r) => r.key)) + 1, id: null, label: '', code: '', active: true }])} className="self-start"><Icon name="plus" size={16} />{t('addSize')}</Button>
      ) : null}
    </div>
  );
}
