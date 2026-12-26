'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { FormMessage, useActionForm } from '@/components/forms/ActionForm';
import { FieldError } from '@/components/forms/CellField';
import { RadioCards, SelectField, SubmitButton, TextArea, TextField } from '@/components/forms/fields';
import { parseRiyals } from '@/domain/amounts';
import { BILL_NOTE_MAX, BILL_NUMBER_MAX } from '@/domain/modules/buy/account';
import { BOUGHT } from '@/domain/modules/buy/share';
import { priceInput } from '@/domain/catalog';
import { purchaseNumber, vatIncluded } from '@/domain/order';
import { formatDate, formatDay, formatMoney } from '@/i18n/format';
import { isolate } from '@/i18n/text';
import type { BillForm } from '@/server/modules/buy/bills';

/** An invoice or a credit note as it is written on the supplier's paper, and what it is for. */
export function BillFields({ form, kind: first, receipt, creditsId, order }: { form: BillForm; kind: 'invoice' | 'credit' | 'opening'; /** The delivery or the invoice the page was opened for */ receipt: string | null; creditsId: string | null; order: number | null }) {
  const t = useTranslations('buy.fields');
  const locale = useLocale();
  const { state } = useActionForm();
  const sent = state.values;
  const { bill } = form;
  const [kind, setKind] = useState(sent?.kind ?? first);
  const [ticked, setTicked] = useState<readonly string[]>(() => form.deliveries.map((d) => d.receiptId).filter((id) => (sent ? sent[`receipt:${id}`] === 'on' : bill ? bill.receipts.includes(id) : id === receipt)));
  const [total, setTotal] = useState(sent?.total ?? (bill ? priceInput(bill.total) : ''));
  // The order or the invoice it names: with one, what it was for is known.
  const [names, setNames] = useState(sent ? sent.order || sent.creditsId || '' : String(bill?.order ?? bill?.creditsId ?? order ?? creditsId ?? ''));
  const chosen = form.deliveries.filter((d) => ticked.includes(d.receiptId));
  const known = chosen.length > 0 && chosen.every((d) => d.value !== null);
  const halalas = parseRiyals(total);
  const invoice = kind === 'invoice';
  const goodsError = state.errors?.goods;
  return (
    <div className="flex flex-col gap-4" onChange={(e) => { const input = e.target as HTMLInputElement; if (input.name === 'kind') { setKind(input.value); setNames(''); } if (input.name === 'total') setTotal(input.value); if (input.name === 'order' || input.name === 'creditsId') setNames(input.value); }}>
      {bill || kind === 'opening' ? (
        <input type="hidden" name="kind" value={kind} />
      ) : (
        <RadioCards name="kind" legend={t('billKind')} defaultValue={kind} options={[{ value: 'invoice', label: t('kinds.invoice'), hint: t('kindHints.invoice') }, { value: 'credit', label: t('kinds.credit'), hint: t('kindHints.credit') }]} />
      )}
      {invoice && form.deliveries.length ? (
        <fieldset className="m-0 flex min-w-0 flex-col gap-2 border-0 p-0">
          <legend className="mb-1 p-0 text-xs font-semibold text-muted">{t('billFor')}</legend>
          <ul className="m-0 grid list-none grid-cols-[repeat(auto-fill,minmax(min(100%,260px),1fr))] gap-2 p-0">
            {form.deliveries.map((d) => (
              <li key={d.receiptId}>
                <label className="flex min-h-11 cursor-pointer items-start gap-2.5 rounded-[10px] border border-line bg-surface px-3 py-2.5 has-checked:border-ink has-checked:bg-surface-2">
                  <input
                    type="checkbox"
                    name={`receipt:${d.receiptId}`}
                    defaultChecked={ticked.includes(d.receiptId)}
                    onChange={(e) => { const on = e.currentTarget.checked; setTicked((all) => (on ? [...all, d.receiptId] : all.filter((x) => x !== d.receiptId))); }}
                    className="mt-0.5 size-4 flex-none accent-[var(--ink)]"
                  />
                  <span className="flex flex-col">
                    <span className="font-semibold">{t('delivery', { order: isolate(purchaseNumber(d.order)), date: formatDate(d.at, locale) })}</span>
                    <span className="text-[12.5px] text-muted">{[d.theirNumber ? t('numberIs', { number: isolate(d.theirNumber) }) : null, d.value === null ? t('noPrices') : formatMoney(d.value, locale)].filter(Boolean).join(' · ')}</span>
                  </span>
                </label>
              </li>
            ))}
          </ul>
          <FieldError id="goods-error" error={goodsError} />
        </fieldset>
      ) : null}
      {invoice && form.orders.length && !chosen.length ? (
        <SelectField name="order" label={t('aheadOf')} hint={t('aheadOfHint')} defaultValue={sent?.order ?? String(bill?.order ?? order ?? '')} className="max-w-[340px]" options={[{ value: '', label: t('noOrder') }, ...form.orders.map((n) => ({ value: String(n), label: purchaseNumber(n) }))]} />
      ) : null}
      {kind === 'credit' && form.invoices.length ? (
        <SelectField
          name="creditsId"
          label={t('credits')}
          hint={t('creditsHint')}
          defaultValue={bill?.creditsId ?? creditsId ?? ''}
          className="max-w-[420px]"
          options={[{ value: '', label: t('creditsNone') }, ...form.invoices.map((b) => ({ value: b.id, label: [b.number ?? '—', formatDay(b.day, locale), formatMoney(b.total, locale)].join(' · ') }))]}
        />
      ) : null}
      {form.asks && kind !== 'opening' && !chosen.length && !names ? (
        <RadioCards
          key={kind}
          name="bought"
          legend={t(kind === 'credit' ? 'boughtBack' : 'bought')}
          defaultValue={bill?.bought ?? form.asks.bought ?? undefined}
          options={BOUGHT.map((b) => ({ value: b, label: t(`boughtKinds.${b}`), hint: b === 'goods' && kind !== 'credit' ? t('boughtGoodsHint') : undefined }))}
        />
      ) : null}
      <div className="grid items-start gap-4 wide:grid-cols-3">
        {kind === 'opening' ? null : <TextField name="number" label={t(kind === 'credit' ? 'creditNumber' : 'theirNumber')} optional={!form.supplier.vat} defaultValue={bill?.number ?? chosen.find((d) => d.theirNumber)?.theirNumber ?? ''} dir="ltr" autoComplete="off" maxLength={BILL_NUMBER_MAX} />}
        <TextField name="day" label={t('billDay')} type="date" defaultValue={bill?.day ?? form.today} max={form.today} />
        {kind === 'credit' ? null : <TextField name="dueOn" label={t('dueOn')} type="date" optional={!bill} defaultValue={bill?.dueOn ?? ''} hint={bill ? undefined : t('dueOnHint', { days: form.supplier.creditDays })} />}
      </div>
      <div className="grid items-start gap-4 wide:grid-cols-3">
        <TextField name="total" label={t(kind === 'credit' ? (form.supplier.vat ? 'creditTotalVat' : 'creditTotal') : form.supplier.vat && kind !== 'opening' ? 'billTotalVat' : 'billTotal')} defaultValue={bill ? priceInput(bill.total) : ''} dir="ltr" inputMode="decimal" autoComplete="off" maxLength={14} hint={invoice && known ? t('billExpected', { amount: formatMoney(chosen.reduce((sum, d) => sum + (d.value ?? 0), 0), locale) }) : undefined} />
        {form.supplier.vat && kind !== 'opening' ? (
          <TextField name="vat" label={t('vatOfIt')} optional defaultValue={bill ? priceInput(bill.vat) : ''} dir="ltr" inputMode="decimal" autoComplete="off" maxLength={14} hint={halalas ? t('vatHint', { amount: formatMoney(vatIncluded(halalas), locale) }) : t('vatHintPlain')} />
        ) : null}
      </div>
      <TextArea name="note" label={t('billNote')} optional defaultValue={bill?.note ?? ''} dir="auto" maxLength={BILL_NOTE_MAX} />
      <FormMessage />
      <SubmitButton className="self-start">{t(bill ? 'saveAgain' : kind === 'credit' ? 'recordCredit' : 'recordBill')}</SubmitButton>
    </div>
  );
}
