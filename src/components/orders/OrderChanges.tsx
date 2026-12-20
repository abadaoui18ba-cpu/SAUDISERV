'use client';

import { useLocale, useTranslations } from 'next-intl';
import { ActionForm, FormMessage } from '@/components/forms/ActionForm';
import { CheckboxField, SelectField, SubmitButton, TextArea, TextField } from '@/components/forms/fields';
import type { FormAction } from '@/components/forms/state';
import { Icon } from '@/components/ui/Icon';
import { CANCEL_REASON_MAX, DEFAULT_FITTING_TIME, DELIVERY_NOTE_MAX, PAYMENT_METHODS } from '@/domain/order';
import { formatMoney } from '@/i18n/format';

/**
 * The changes the counter makes on an order's page. Each form posts to its server action, which
 * checks the rule again; the browser only helps with the date limits.
 */

/** A new promised date (rule 6: the person at the counter can always change it). */
export function PromisedForm({ action, promisedOn, today }: { action: FormAction; promisedOn: string; today: string }) {
  const t = useTranslations('orders');
  return (
    <ActionForm action={action} className="flex flex-col gap-2">
      <div className="flex flex-wrap items-end gap-2">
        <TextField name="promisedOn" type="date" label={t('page.changes.promised.label')} defaultValue={promisedOn} min={today} className="min-w-[160px] flex-1" />
        <SubmitButton variant="secondary">{t('page.changes.promised.submit')}</SubmitButton>
      </div>
      <FormMessage />
    </ActionForm>
  );
}

/** Book the fitting, or move the one booked: on or before the promised date. */
export function FittingForm({
  action,
  booked,
  suggestedDay,
  today,
  promisedOn,
}: {
  action: FormAction;
  /** The fitting booked, in Riyadh time */
  booked: { day: string; time: string } | null;
  suggestedDay: string;
  today: string;
  promisedOn: string;
}) {
  const t = useTranslations('orders');
  return (
    <ActionForm action={action} className="flex flex-col gap-2">
      {booked ? <input type="hidden" name="moving" value="1" /> : null}
      <div className="flex flex-wrap items-start gap-2">
        <TextField
          name="fittingDay"
          type="date"
          label={t('take.form.fittingDay')}
          hint={t('take.form.fittingHint')}
          defaultValue={booked?.day ?? suggestedDay}
          min={today}
          max={promisedOn}
          className="min-w-[160px] flex-1"
        />
        <TextField name="fittingTime" type="time" label={t('take.form.fittingTime')} defaultValue={booked?.time ?? DEFAULT_FITTING_TIME} step={900} className="w-[130px]" />
      </div>
      <SubmitButton variant="secondary" className="self-start">
        {booked ? t('page.changes.fitting.submitMove') : t('page.changes.fitting.submitBook')}
      </SubmitButton>
      <FormMessage />
    </ActionForm>
  );
}

/** A form of one button and its answer: mark the fitting done, cancel it, book the day offered. */
export function ButtonForm({
  action,
  label,
  icon,
  variant = 'secondary',
  small = false,
}: {
  action: FormAction;
  label: string;
  icon?: 'check' | 'x';
  variant?: 'secondary' | 'danger';
  small?: boolean;
}) {
  return (
    <ActionForm action={action} className="flex flex-col gap-2">
      <SubmitButton variant={variant} size={small ? 'sm' : 'md'} className="self-start">
        {icon ? <Icon name={icon} size={16} /> : null}
        {label}
      </SubmitButton>
      <FormMessage />
    </ActionForm>
  );
}

/** Pickup from the showroom, or delivery by the shop's driver with directions. */
export function DeliveryForm({ action, delivery, note }: { action: FormAction; delivery: boolean; note: string | null }) {
  const t = useTranslations('orders');
  return (
    <ActionForm action={action} className="group flex flex-col gap-2">
      <CheckboxField name="delivery" label={t('take.form.delivery')} defaultChecked={delivery} />
      {/* The directions only matter for a delivery; they are kept out of sight otherwise. */}
      <div className="hidden group-has-checked:block">
        <TextArea name="deliveryNote" label={t('take.form.deliveryNote')} optional defaultValue={note ?? ''} maxLength={DELIVERY_NOTE_MAX} rows={2} />
      </div>
      <SubmitButton variant="secondary" className="self-start">
        {t('page.changes.delivery.submit')}
      </SubmitButton>
      <FormMessage />
    </ActionForm>
  );
}

/** Cancelling, with a reason: only before cutting and when nothing was paid. */
/**
 * Cancelling the order: the reason, and when money was paid, how all of it is given back. The
 * amount the page showed goes with the form, so a payment made meanwhile stops it.
 */
export function CancelForm({ action, refund, invoice }: { action: FormAction; refund: number; invoice: string | null }) {
  const t = useTranslations('orders');
  const locale = useLocale();
  const methods = PAYMENT_METHODS.map((m) => ({ value: m, label: t(`methods.${m}`) }));
  return (
    <ActionForm action={action} className="flex flex-col gap-2">
      <TextArea name="reason" label={t('page.changes.cancel.reason')} maxLength={CANCEL_REASON_MAX} rows={2} />
      {refund > 0 ? (
        <>
          <input type="hidden" name="refund" value={refund} />
          <p className="m-0">
            <b>{t('page.changes.cancel.refund', { amount: formatMoney(refund, locale) })}</b>
            <br />
            <span className="text-[12.5px] text-muted">{t('page.changes.cancel.refundHint')}</span>
          </p>
          <SelectField name="method" label={t('page.changes.cancel.refundMethod')} options={methods} defaultValue="cash" className="w-[190px]" />
        </>
      ) : null}
      {invoice ? <p className="m-0 text-[12.5px] text-muted">{t('page.changes.cancel.creditNote', { number: invoice })}</p> : null}
      <SubmitButton variant="danger" className="self-start">
        <Icon name="x" size={16} />
        {t('page.changes.cancel.submit')}
      </SubmitButton>
      <FormMessage />
    </ActionForm>
  );
}
