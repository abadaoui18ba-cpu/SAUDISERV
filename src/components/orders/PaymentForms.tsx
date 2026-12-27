'use client';

import { useLocale, useTranslations } from 'next-intl';
import Link from 'next/link';
import { useState } from 'react';
import { ActionForm, FormMessage } from '@/components/forms/ActionForm';
import { CheckboxField, SelectField, SubmitButton, TextField } from '@/components/forms/fields';
import type { FormAction } from '@/components/forms/state';
import { buttonClass } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import { parsePrice, priceInput } from '@/domain/catalog';
import { PAYMENT_METHODS, type PaymentMethod } from '@/domain/order';
import { CORRECTION_REASON_MAX } from '@/domain/payment';
import { formatMoney } from '@/i18n/format';

/**
 * Money on an order's page (the prototype's pay tab and its "Hand over" button). Each form posts
 * to its server action, which checks every rule again: the amount against the balance, the
 * pickup code, and what is owed.
 */

function useMethods() {
  const t = useTranslations('orders');
  return PAYMENT_METHODS.map((m) => ({ value: m, label: t(`methods.${m}`) }));
}

/** A payment after the deposit, up to the balance (the prototype's "Record payment"). */
export function PaymentForm({ action, balance }: { action: FormAction; balance: number }) {
  const t = useTranslations('orders');
  const methods = useMethods();
  return (
    <ActionForm action={action} className="flex flex-col gap-3">
      <div className="flex flex-wrap items-start gap-3">
        <TextField name="amount" label={t('page.payments.amount')} defaultValue={priceInput(balance)} inputMode="decimal" dir="ltr" autoComplete="off" className="w-[150px]" />
        <SelectField name="method" label={t('page.payments.method')} options={methods} defaultValue="cash" className="w-[190px]" />
      </div>
      <SubmitButton className="self-start">{t('page.payments.record')}</SubmitButton>
      <FormMessage />
    </ActionForm>
  );
}

/** What was really received, in place of a payment recorded wrongly (decision 348). `leave` closes the form without a change. */
export function CorrectionForm({ action, payment, limit, leave }: { action: FormAction; payment: { amount: number; method: PaymentMethod }; limit: number; leave: string }) {
  const t = useTranslations('orders');
  const locale = useLocale();
  const methods = useMethods();
  return (
    <ActionForm action={action} className="flex flex-col gap-3">
      <div className="flex flex-wrap items-start gap-3">
        <TextField
          name="amount"
          label={t('page.payments.fix.amount')}
          hint={t('page.payments.fix.amountHint', { limit: formatMoney(limit, locale) })}
          defaultValue={priceInput(payment.amount)}
          inputMode="decimal"
          dir="ltr"
          autoComplete="off"
          autoFocus
          className="w-[210px]"
        />
        <SelectField name="method" label={t('page.payments.method')} options={methods} defaultValue={payment.method} className="w-[190px]" />
      </div>
      <TextField name="reason" label={t('page.payments.fix.reason')} hint={t('page.payments.fix.reasonHint')} maxLength={CORRECTION_REASON_MAX} autoComplete="off" />
      <div className="flex flex-wrap items-center gap-2">
        <SubmitButton>{t('page.payments.fix.submit')}</SubmitButton>
        <Link href={leave} scroll={false} className={buttonClass('quiet')}>
          {t('page.payments.fix.leave')}
        </Link>
      </div>
      <FormMessage />
    </ActionForm>
  );
}

/**
 * Handing the order over, or confirming the driver delivered it (rule 9): the pickup code, and
 * the balance paid now or, ticked in so many words, owed by the customer (decision 1).
 */
export function HandOverForm({ action, balance, delivery }: { action: FormAction; balance: number; delivery: boolean }) {
  const t = useTranslations('orders');
  const locale = useLocale();
  const methods = useMethods();
  const [paidTyped, setPaidTyped] = useState(priceInput(balance));
  const paid = paidTyped.trim() === '' ? 0 : parsePrice(paidTyped);
  const owed = paid !== null && paid < balance ? balance - paid : 0;
  return (
    <ActionForm action={action} className="flex flex-col gap-3">
      <TextField
        name="code"
        label={t('page.handoverForm.code')}
        hint={t('page.handoverForm.codeHint')}
        inputMode="numeric"
        autoComplete="off"
        maxLength={8}
        dir="ltr"
        className="max-w-[260px]"
      />
      {balance > 0 ? (
        <>
          <p className="m-0">
            <span className="text-muted">{t('page.payments.balance')}:</span> <b className="text-late">{formatMoney(balance, locale)}</b>
          </p>
          <div className="flex flex-wrap items-start gap-3">
            <TextField
              name="paid"
              label={t('page.handoverForm.paidNow')}
              defaultValue={priceInput(balance)}
              onChange={(e) => setPaidTyped(e.currentTarget.value)}
              inputMode="decimal"
              dir="ltr"
              autoComplete="off"
              className="w-[150px]"
            />
            <SelectField name="method" label={t('page.payments.method')} options={methods} defaultValue="cash" className="w-[190px]" />
          </div>
          <CheckboxField name="owe" label={t('page.handoverForm.owe')} hint={owed > 0 ? t('page.handoverForm.owedHint', { amount: formatMoney(owed, locale) }) : t('page.handoverForm.oweHint')} />
        </>
      ) : (
        <p className="m-0 text-good">{t('page.handoverForm.paidInFull')}</p>
      )}
      <SubmitButton className="self-start">
        <Icon name="check" size={16} />
        {delivery ? t('page.handoverForm.confirmDelivery') : t('page.handoverForm.submit')}
      </SubmitButton>
      <FormMessage />
    </ActionForm>
  );
}
