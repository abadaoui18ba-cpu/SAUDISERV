'use client';

import { useTranslations } from 'next-intl';
import { useId } from 'react';
import { useActionForm } from '@/components/forms/ActionForm';
import { TextField } from '@/components/forms/fields';
import { REFERENCE_MAX } from '@/domain/subscription';

/**
 * The transfer's reference on the console's payment and plan forms. When Khayt's record has it
 * already, the answer says where, and a box to say that this is another transfer shows under it
 * (decision 367): it holds that reference alone, so it says nothing of the next one typed.
 */
export function TransferReference() {
  const t = useTranslations('admin.shop.plan.pay');
  const { state } = useActionForm();
  const id = useId();
  const used = state.values?.usedReference;
  return (
    <div className="flex flex-col gap-1">
      <TextField name="reference" label={t('reference')} hint={t('referenceHint')} maxLength={REFERENCE_MAX} dir="auto" autoComplete="off" />
      {used ? (
        <label htmlFor={id} className="flex min-h-10 cursor-pointer items-center gap-2.5 font-semibold max-wide:min-h-11">
          <input id={id} type="checkbox" name="otherTransfer" value={used} className="size-[18px] flex-none cursor-pointer accent-[var(--ink)]" />
          {t('otherTransfer')}
        </label>
      ) : null}
    </div>
  );
}
