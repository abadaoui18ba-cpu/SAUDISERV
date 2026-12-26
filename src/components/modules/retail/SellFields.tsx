'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useId, useMemo, useRef, useState } from 'react';
import { FormMessage, useActionForm } from '@/components/forms/ActionForm';
import { FieldError, INPUT } from '@/components/forms/CellField';
import { SubmitButton } from '@/components/forms/fields';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Icon } from '@/components/ui/Icon';
import { parsePrice } from '@/domain/catalog';
import type { GoodsGroup } from '@/domain/modules/retail/ready';
import { lineOf } from '@/domain/modules/retail/sale';
import { formatMoney } from '@/i18n/format';
import { isolate } from '@/i18n/text';
import type { SellView } from '@/server/modules/retail/sell';
import { GoBar } from './GoBar';
import type { AddOwn } from './OwnItem';
import { PayBy } from './PayBy';
import { addSize, BasketRows, basketJson, Picker, rowQuantity, sizesById, typedRows, type Row } from './Picker';

export interface Buyer {
  id: string;
  name: string;
  tail: string | null;
}
export type FindBuyers = (typed: string) => Promise<{ buyers: Buyer[]; more: boolean }>;

/** A sale at the counter: what the customer buys, what it comes to, and how they pay. */
export function SellFields({ view, groups, methods, find, add, start }: { view: SellView; groups: Record<GoodsGroup, string>; methods: { value: string; label: string }[]; find: FindBuyers; add: AddOwn; /** What the items are searched for as the page opens */ start: string }) {
  const t = useTranslations('retail.fields');
  const locale = useLocale();
  const { state } = useActionForm();
  const id = useId();
  const sent = state.values;
  const sizes = useMemo(() => sizesById(view.goods), [view.goods]);
  const [picked, setRows] = useState<Row[]>(() => typedRows(sent?.rows));
  // Something put aside since it was picked is out of the basket.
  const rows = picked.filter((r) => sizes.has(r.size));
  const [discount, setDiscount] = useState(sent?.discount ?? '');
  const [method, setMethod] = useState(sent?.method ?? '');
  const [received, setReceived] = useState('');

  const before = rows.reduce((sum, r) => {
    const found = sizes.get(r.size), n = rowQuantity(r, found);
    return sum + (found && n ? lineOf(found.good.price, n, found.good.unit).total : 0);
  }, 0);
  const off = view.manages && discount.trim() ? parsePrice(discount) : 0;
  const total = before - (off ?? 0);
  const given = received.trim() ? parsePrice(received) : null, change = given === null ? null : given - total;
  const pick = (size: string) => setRows((all) => addSize(all, size, sizes.get(size)?.good.unit ?? 'piece'));
  const errors = state.errors ?? {};
  return (
    <div className="grid items-start gap-4 wide:grid-cols-[minmax(0,1fr)_minmax(320px,390px)]">
      <Card>
        <Picker goods={view.goods} groups={groups} onPick={pick} locale={locale} own={view.manages ? { add, vat: view.vat } : null} start={start} />
      </Card>
      <Card title={t('basket')} titleId={`${id}-basket`} className="wide:sticky wide:top-[77px]">
        <input type="hidden" name="rows" value={JSON.stringify(rows)} />
        <input type="hidden" name="basket" value={basketJson(rows, sizes)} />
        <input type="hidden" name="shown" value={total} />
        <BasketRows rows={rows} sizes={sizes} onChange={setRows} empty={t('basketEmpty')} locale={locale} />
        <FieldError id={`${id}-basket-error`} error={errors.basket} />
        {view.manages && rows.length ? (
          <div className="flex flex-col gap-1">
            <label htmlFor={`${id}-discount`} className="text-xs font-semibold text-muted">{t('discount')}</label>
            <input id={`${id}-discount`} name="discount" value={discount} onChange={(e) => setDiscount(e.currentTarget.value)} inputMode="decimal" dir="ltr" autoComplete="off" maxLength={9} aria-invalid={errors.discount || off === null ? true : undefined} aria-describedby={`${id}-discount-error`} className={`${INPUT} max-w-[140px]`} />
            <FieldError id={`${id}-discount-error`} error={errors.discount ?? (off === null ? t('wrongMoney') : undefined)} />
          </div>
        ) : null}
        <dl className="m-0 flex flex-col gap-1">
          {off ? <div className="flex justify-between gap-4 text-muted"><dt>{t('before')}</dt><dd className="m-0 [font-variant-numeric:tabular-nums]">{formatMoney(before, locale)}</dd></div> : null}
          <div className="flex items-baseline justify-between gap-4"><dt className="font-semibold">{t('total')}</dt><dd className="m-0 text-2xl font-bold [font-variant-numeric:tabular-nums]">{formatMoney(total, locale)}</dd></div>
          {view.vat ? <div className="text-end text-[12.5px] text-muted">{t('vat')}</div> : null}
        </dl>
        {view.order ? null : <CustomerPick find={find} initial={sent?.customer ? { id: sent.customer, name: sent.customerName ?? '', tail: null } : null} error={errors.customer} />}
        <PayBy id="pay" legend={t('method')} methods={methods} value={method} onChange={setMethod} error={errors.method} />
        {method === 'cash' && total > 0 ? (
          <div className="flex flex-wrap items-end gap-3">
            <div className="flex flex-col gap-1">
              <label htmlFor={`${id}-received`} className="text-xs font-semibold text-muted">{t('received')}</label>
              <input id={`${id}-received`} value={received} onChange={(e) => setReceived(e.currentTarget.value)} inputMode="decimal" dir="ltr" autoComplete="off" maxLength={9} className={`${INPUT} max-w-[140px]`} />
            </div>
            {change !== null && change >= 0 ? <p className="m-0 pb-2" role="status">{t('change')}: <b className="[font-variant-numeric:tabular-nums]">{formatMoney(change, locale)}</b></p> : null}
          </div>
        ) : null}
        <FormMessage />
        <SubmitButton className="self-stretch">{rows.length && total > 0 ? t('sellFor', { total: formatMoney(total, locale) }) : t('sell')}</SubmitButton>
      </Card>
      {rows.length ? <GoBar to="pay" what={t('goPay', { count: rows.length, total: formatMoney(total, locale) })} go={t('pay')} /> : null}
    </div>
  );
}

/** A customer of the shop, found by name or mobile as it is typed; without one, the sale is a cash customer's. */
function CustomerPick({ find, initial, error }: { find: FindBuyers; initial: Buyer | null; error?: string }) {
  const t = useTranslations('retail.fields');
  const id = useId();
  const [chosen, setChosen] = useState<Buyer | null>(initial);
  const [typed, setTyped] = useState('');
  const [found, setFound] = useState<{ buyers: Buyer[]; more: boolean } | 'searching' | null>(null);
  const waiting = useRef<{ timer: ReturnType<typeof setTimeout> | null; asked: number }>({ timer: null, asked: 0 });
  const search = (value: string) => {
    setTyped(value);
    if (waiting.current.timer) clearTimeout(waiting.current.timer);
    const asked = ++waiting.current.asked;
    if (value.trim().length < 2) return setFound(null);
    setFound('searching');
    waiting.current.timer = setTimeout(() => {
      // An answer that comes after another letter was typed isn't shown.
      find(value).then((answer) => { if (asked === waiting.current.asked) setFound(answer); }, () => { if (asked === waiting.current.asked) setFound(null); });
    }, 300);
  };
  if (chosen) {
    return (
      <div className="flex items-center gap-2 rounded-lg border border-line bg-surface-2 px-3 py-2">
        <input type="hidden" name="customer" value={chosen.id} />
        <input type="hidden" name="customerName" value={chosen.name} />
        <Icon name="user" size={16} className="flex-none text-muted" />
        <span className="min-w-0 flex-1 font-semibold"><bdi>{chosen.name}</bdi>{chosen.tail ? <small className="block text-[12.5px] font-normal text-muted">{t('endsIn', { tail: chosen.tail })}</small> : null}</span>
        <Button variant="quiet" size="sm" onClick={() => { setChosen(null); setTyped(''); setFound(null); }} aria-label={t('removeCustomer')}><Icon name="x" size={15} /></Button>
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={`${id}-find`} className="text-xs font-semibold text-muted">{t('customer')}</label>
      <input id={`${id}-find`} type="search" value={typed} onChange={(e) => search(e.currentTarget.value)} placeholder={t('findCustomer')} autoComplete="off" aria-describedby={`${id}-find-hint`} aria-invalid={error ? true : undefined} onKeyDown={(e) => { if (e.key === 'Enter') e.preventDefault(); }} className={INPUT} />
      <p id={`${id}-find-hint`} className="m-0 text-[12.5px] text-muted">{t('customerOptional')}</p>
      <FieldError id={`${id}-find-error`} error={error} />
      <div aria-live="polite">
        {found === 'searching' ? <p className="m-0 text-[12.5px] text-muted">{t('searching')}</p> : null}
        {found && found !== 'searching' ? (
          found.buyers.length ? (
            <ul className="m-0 flex list-none flex-col rounded-lg border border-line p-0">
              {found.buyers.map((b) => (
                <li key={b.id} className="border-b border-line last:border-b-0">
                  <button type="button" onClick={() => setChosen(b)} aria-label={t('chooseCustomer', { name: isolate(b.name) })} className="flex min-h-11 w-full cursor-pointer items-center justify-between gap-3 bg-transparent px-3 text-start hover:bg-surface-2">
                    <b className="min-w-0"><bdi>{b.name}</bdi></b>
                    {b.tail ? <small className="flex-none text-[12.5px] text-muted">{t('endsIn', { tail: b.tail })}</small> : null}
                  </button>
                </li>
              ))}
              {found.more ? <li className="px-3 py-2 text-[12.5px] text-muted">{t('moreCustomers')}</li> : null}
            </ul>
          ) : (
            <p className="m-0 text-[12.5px] text-muted">{t('noCustomer')}</p>
          )
        ) : null}
      </div>
    </div>
  );
}
