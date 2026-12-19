'use client';

import { useTranslations } from 'next-intl';
import { ActionForm, FormMessage } from '@/components/forms/ActionForm';
import { SubmitButton, TextField } from '@/components/forms/fields';
import type { FormAction } from '@/components/forms/state';
import { QUICK_CHECK } from '@/domain/measurements';

type QuickMeasure = (typeof QUICK_CHECK.measures)[number];

/**
 * The quick check of out-of-date measurements (studio.js): length, chest and sleeve measured
 * again, in centimetres, starting from the values on file.
 */
export function QuickCheckForm({ action, values }: { action: FormAction; values: Record<QuickMeasure, number> }) {
  const t = useTranslations('customers');
  return (
    <ActionForm action={action} className="flex flex-col gap-1.5 border-t border-dashed border-tape pt-2">
      <b>{t('quick.title')}</b>
      <div className="flex flex-wrap items-end gap-2.5">
        {QUICK_CHECK.measures.map((m) => (
          <TextField
            key={m}
            name={m}
            label={t(`measures.${m}`)}
            inputMode="decimal"
            autoComplete="off"
            defaultValue={String(values[m])}
            className="w-[92px]"
          />
        ))}
        <SubmitButton>{t('quick.save')}</SubmitButton>
      </div>
      <p className="m-0 text-[12.5px] text-muted">{t('quick.hint')}</p>
      <FormMessage />
    </ActionForm>
  );
}
