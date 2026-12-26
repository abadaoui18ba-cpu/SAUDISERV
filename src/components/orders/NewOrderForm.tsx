'use client';

import { useLocale, useTranslations } from 'next-intl';
import { Fragment, useId, useState, type ReactNode } from 'react';
import { ActionForm, FormMessage, useActionForm } from '@/components/forms/ActionForm';
import { COVER, FOCUS } from '@/components/forms/cover';
import { SubmitButton } from '@/components/forms/fields';
import type { FormAction } from '@/components/forms/state';
import { TakeFoot } from '@/components/take/TakeFoot';
import { Icon } from '@/components/ui/Icon';
import type { Day } from '@/domain/calendar';
import { parsePrice, priceInput } from '@/domain/catalog';
import { bestOffer, offerCut, type Offer } from '@/domain/offer';
import {
  BULK_PIECES,
  DEFAULT_FITTING_TIME,
  DELIVERY_NOTE_MAX,
  itemPrice,
  NOTE_MAX,
  OWN_CLOTH_MAX,
  PAYMENT_METHODS,
  promisedDay,
  suggestedDeposit,
  suggestedFittingDay,
  suggestedWorkDays,
  vatIncluded,
  type Workload,
} from '@/domain/order';
import type { OrderSettings } from '@/domain/settings';
import { formatDay, formatMetres, formatMoney, signedMoney } from '@/i18n/format';
import { localName } from '@/i18n/text';
import type { ClothOffer, EidOrders } from '@/server/modules/registry';

export interface NewOrderPiece {
  /** What the note is for: anything for the workshop, what to change, what to redo */
  note: 'note' | 'noteAlteration' | 'noteRework';
  noteRequired: boolean;
  /** "1 × Thobe" names the garment */
  garmentName: string;
  /** One piece before add-ons and rush, halalas */
  base: number;
  free: boolean;
  workDays: number;
  maxQuantity: number;
}

export interface NewOrderFormProps {
  action: FormAction;
  today: Day;
  settings: OrderSettings;
  workload: Workload;
  /** Its prices include VAT: the shop is registered for it (decision 350) */
  vat: boolean;
  piece: NewOrderPiece;
  /** The shop's cloths it may be made from; null where the stock has nothing to ask (decision 408) */
  cloth: ClothOffer | null;
  /** The shop's offers that hold for this order now (decision 476); none for an alteration or a piece made again */
  offers: Offer[];
  /** The coming Eid's last day for orders (decision 473); `owner`: they may promise a day before it even after that */
  eid: (EidOrders & { owner: boolean }) | null;
  addOns: { id: string; name: string; price: number }[];
  /** Who the order is for, at the head of the summary: the person, then the customer when they differ */
  forWhom: string[];
  branches: { id: string; name: string }[];
  branchId: string | null;
  /** On the phone's steps to an order, the total and the button sit at the foot of the screen. */
  phone?: boolean;
}

const INPUT =
  'min-h-10 w-full rounded-lg border border-line bg-surface px-2.5 text-ink placeholder:text-muted aria-invalid:border-bad max-wide:min-h-11 max-wide:text-base';

/** The last day the shop takes an order for Eid: before it, so that the customer hears it; after it, why a day before Eid isn't promised. */
function EidLine({ eid, today, promised }: { eid: EidOrders & { owner: boolean }; today: Day; promised: Day }) {
  const t = useTranslations('orders.take.eid');
  const locale = useLocale();
  const closed = today > eid.lastDay, day = formatDay(eid.lastDay, locale, true), feast = formatDay(eid.eid, locale);
  if (!closed) return <p className="m-0 text-[12.5px] text-muted">{t('ahead', { day })}</p>;
  return promised < eid.eid ? <p className="m-0 text-[12.5px] font-semibold text-late">{t(eid.owner ? 'closedOwner' : 'closed', { day, eid: feast })}</p> : null;
}

/**
 * The last step of a new order (the prototype wizard's "Price and date"): quantity, add-ons and
 * rush, the price with its VAT, the deposit, the promised date suggested from the workload,
 * a fitting and delivery. Everything is worked out again on the server.
 */
export function NewOrderForm(props: NewOrderFormProps) {
  return (
    <ActionForm action={props.action} className={props.phone ? 'flex flex-1 flex-col gap-4' : 'flex flex-col gap-4'}>
      <Fields {...props} />
    </ActionForm>
  );
}

function Fields({ today, settings, workload, vat, piece, cloth, offers, eid, addOns, forWhom, branches, branchId, phone = false }: NewOrderFormProps) {
  const t = useTranslations('orders');
  const tf = useTranslations('forms');
  const locale = useLocale();
  const { state, pending } = useActionForm();
  const sent = state.values;
  const errors = state.errors ?? {};

  // A refused form comes back with what was typed: start from it.
  const [quantityText, setQuantityText] = useState(sent?.quantity ?? '1');
  const [rush, setRush] = useState(sent ? sent.rush === 'on' : false);
  const [chosen, setChosen] = useState<string[]>(() => addOns.filter((a) => sent?.[`addOn:${a.id}`] === 'on').map((a) => a.id));
  const defaultDeposit = settings.depositPercent > 0 ? String(settings.depositPercent) : 'none';
  const [deposit, setDeposit] = useState(sent?.deposit ?? defaultDeposit);
  const [amountTyped, setAmountTyped] = useState<string | null>(sent?.depositAmount ?? null);
  const [method, setMethod] = useState(sent?.method ?? 'cash');
  const [promisedTyped, setPromisedTyped] = useState<string | null>(sent?.promisedOn ?? null);
  const [fitting, setFitting] = useState(sent ? sent.fitting === 'on' : false);
  const [fittingDayTyped, setFittingDayTyped] = useState<string | null>(sent?.fittingDay ?? null);
  const [fittingTime, setFittingTime] = useState(sent?.fittingTime ?? DEFAULT_FITTING_TIME);
  const [delivery, setDelivery] = useState(sent ? sent.delivery === 'on' : false);

  // Only what the counter picked by hand: Khayt's own pick is made again for what the form says now.
  const [offerChosen, setOfferChosen] = useState<string | null>(sent?.offerPicked || null);

  const typedQuantity = Number(quantityText.trim());
  const quantity = Number.isInteger(typedQuantity) && typedQuantity >= 1 && typedQuantity <= piece.maxQuantity ? typedQuantity : 1;
  const plain = itemPrice({
    base: piece.base,
    addOns: addOns.filter((a) => chosen.includes(a.id)).map((a) => a.price),
    quantity,
    rush,
    rushPercent: settings.rushPercent,
    free: piece.free,
  });
  // The offer that takes the most off, unless the counter chose: only those that take something off this many pieces.
  const cutting = offers.map((o) => ({ offer: o, cut: offerCut(o, plain.unit, quantity) })).filter((o) => o.cut > 0);
  const taken = offerChosen === 'none' ? null : (cutting.find((o) => o.offer.id === offerChosen) ?? cutting.find((o) => o.offer === bestOffer(offers, plain.unit, quantity)) ?? null);
  const price = { unit: plain.unit, total: plain.total - (taken?.cut ?? 0) };
  const days = suggestedWorkDays({ garmentDays: piece.workDays, pieces: quantity, rush, load: workload, settings });
  const suggested = promisedDay(today, days, settings.workDays);
  const promised = promisedTyped ?? suggested;
  const fittingSuggested = suggestedFittingDay(today, days, settings.workDays);
  const fittingDay = fittingDayTyped ?? (fittingSuggested > promised ? promised : fittingSuggested);

  const percents = [...new Set([30, 50, settings.depositPercent].filter((p) => p > 0 && p < 100))].sort((a, b) => a - b);
  const depositChoices = [
    { value: 'none', label: t('take.form.depositNone') },
    ...percents.map((p) => ({ value: String(p), label: `${p}%` })),
    { value: '100', label: t('take.form.depositFull') },
  ];
  const takesDeposit = price.total > 0 && deposit !== 'none';
  const amountText = amountTyped ?? priceInput(suggestedDeposit(price.total, Number(deposit)));
  const amount = takesDeposit ? (parsePrice(amountText) ?? 0) : 0;
  const money = (halalas: number) => formatMoney(halalas, locale);
  const noteId = useId();

  return (
    <>
      <div className="flex flex-wrap items-start gap-4">
        <Field label={t('take.form.quantity')} name="quantity" error={errors.quantity} className="w-[120px]">
          {(field) => (
            <input
              {...field}
              name="quantity"
              value={quantityText}
              onChange={(e) => setQuantityText(e.currentTarget.value)}
              inputMode="numeric"
              dir="ltr"
              autoComplete="off"
              maxLength={3}
              className={INPUT}
            />
          )}
        </Field>
        <p className="m-0 mt-6 flex-1 text-[12.5px] text-muted">
          {piece.free ? t('take.form.reworkHint', { count: piece.maxQuantity }) : t('take.form.bulkHint', { count: BULK_PIECES })}
        </p>
      </div>

      {cloth ? <ClothFields offer={cloth} quantity={quantity} /> : null}

      <fieldset className="m-0 flex min-w-0 flex-col gap-2 border-0 p-0">
        <legend className="mb-1 p-0 text-xs font-semibold text-muted">{addOns.length ? t('take.form.addOns') : t('rush')}</legend>
        <div className="flex flex-wrap gap-2">
          {addOns.map((a) => (
            <Toggle
              key={a.id}
              name={`addOn:${a.id}`}
              checked={chosen.includes(a.id)}
              onChange={(on) => setChosen((c) => (on ? [...c, a.id] : c.filter((id) => id !== a.id)))}
            >
              <bdi>{a.name}</bdi> <i className="font-medium not-italic opacity-75">+{money(a.price)}</i>
            </Toggle>
          ))}
          <Toggle name="rush" checked={rush} onChange={setRush}>
            {t('take.form.rush', { percent: settings.rushPercent })}
          </Toggle>
        </div>
        {rush ? <p className="m-0 text-[12.5px] text-muted">{t('take.form.rushHint', { percent: settings.rushDaysPercent })}</p> : null}
      </fieldset>

      <div className="flex flex-col gap-1">
        <label htmlFor={noteId} className="text-xs font-semibold text-muted">
          {t(`take.form.${piece.note}`)}
          {piece.noteRequired ? null : <span className="font-normal"> ({tf('optional')})</span>}
        </label>
        <textarea
          id={noteId}
          name="note"
          defaultValue={sent?.note ?? ''}
          rows={2}
          maxLength={NOTE_MAX}
          aria-invalid={errors.note ? true : undefined}
          aria-describedby={errors.note ? `${noteId}-error` : undefined}
          className={`${INPUT} py-2`}
        />
        <ErrorText id={`${noteId}-error`} error={errors.note} />
      </div>

      <dl className="m-0 flex flex-col rounded-lg border border-line px-3">
        <Row
          term={forWhom.map((name, i) => (
            <Fragment key={i}>
              {i ? ' · ' : null}
              <bdi>{name}</bdi>
            </Fragment>
          ))}
          value={t('item', { quantity, name: piece.garmentName })}
        />
        <Row term={t('take.form.unitPrice')} value={piece.free ? t('free') : money(price.unit)} />
        {taken ? <Row term={t.rich('take.offer.row', { name: localName(locale, taken.offer.nameAr, taken.offer.nameEn), b: (chunks) => <bdi>{chunks}</bdi> })} value={signedMoney(-taken.cut, locale)} /> : null}
        {vat ? <Row term={t('take.form.vat')} value={money(vatIncluded(price.total))} /> : null}
        <Row term={t('take.form.total')} value={piece.free ? t('free') : money(price.total)} total />
      </dl>

      {cutting.length ? (
        <fieldset className="m-0 flex min-w-0 flex-col gap-2 border-0 p-0">
          <legend className="mb-1 p-0 text-xs font-semibold text-muted">{t('take.offer.label')}</legend>
          <input type="hidden" name="offerPicked" value={offerChosen ?? ''} />
          <div className="flex flex-wrap gap-2">
            {cutting.map(({ offer, cut }) => (
              <Pick key={offer.id} name="offer" value={offer.id} checked={taken?.offer.id === offer.id} onPick={setOfferChosen}>
                <bdi>{localName(locale, offer.nameAr, offer.nameEn)}</bdi> <i className="font-medium not-italic opacity-75">{signedMoney(-cut, locale)}</i>
              </Pick>
            ))}
            <Pick name="offer" value="none" checked={!taken} onPick={setOfferChosen}>
              {t('take.offer.none')}
            </Pick>
          </div>
          {cutting.length > 1 ? <p className="m-0 text-[12.5px] text-muted">{t('take.offer.one')}</p> : null}
        </fieldset>
      ) : null}

      {price.total > 0 ? (
        <fieldset className="m-0 flex min-w-0 flex-col gap-2 border-0 p-0">
          <legend className="mb-1 p-0 text-xs font-semibold text-muted">{t('take.form.deposit')}</legend>
          <div className="inline-flex max-w-full flex-wrap gap-0.5 self-start rounded-[22px] bg-idle-bg p-[3px]">
            {depositChoices.map((c) => (
              <label
                key={c.value}
                className={`relative inline-flex min-h-[34px] cursor-pointer items-center rounded-full px-3 font-semibold text-muted has-checked:bg-surface has-checked:text-ink has-checked:shadow-[0_1px_2px_rgba(0,0,0,.12)] max-wide:min-h-11 ${FOCUS}`}
              >
                <input
                  type="radio"
                  name="deposit"
                  value={c.value}
                  checked={deposit === c.value}
                  onChange={() => {
                    setDeposit(c.value);
                    setAmountTyped(null);
                  }}
                  className={COVER}
                />
                {c.label}
              </label>
            ))}
          </div>
          {takesDeposit ? (
            <div className="flex flex-wrap gap-3">
              <Field label={t('take.form.depositAmount')} name="depositAmount" error={errors.depositAmount} className="w-[150px]">
                {(field) => (
                  <input
                    {...field}
                    name="depositAmount"
                    value={amountText}
                    onChange={(e) => setAmountTyped(e.currentTarget.value)}
                    inputMode="decimal"
                    dir="ltr"
                    autoComplete="off"
                    className={INPUT}
                  />
                )}
              </Field>
              <Field label={t('take.form.method')} name="method" error={errors.method} className="w-[190px]">
                {(field) => (
                  <select {...field} name="method" defaultValue={method} onChange={(e) => setMethod(e.currentTarget.value)} className={`${INPUT} cursor-pointer`}>
                    {PAYMENT_METHODS.map((m) => (
                      <option key={m} value={m}>
                        {t(`methods.${m}`)}
                      </option>
                    ))}
                  </select>
                )}
              </Field>
            </div>
          ) : null}
        </fieldset>
      ) : (
        <input type="hidden" name="deposit" value="none" />
      )}

      <div className="flex flex-col gap-0.5 rounded-[10px] border border-dashed border-tape bg-surface-2 px-3.5 py-3">
        <small className="text-[12.5px] text-muted">{t('take.form.suggested')}</small>
        <b className="text-xl font-semibold">{formatDay(suggested, locale, true)}</b>
        <small className="text-[12.5px] text-muted">
          {t('take.form.suggestedLine', { days, deposit: money(amount), balance: money(Math.max(0, price.total - amount)) })}
        </small>
        {workload.tailorPiecesPerDay === 0 ? <small className="text-[12.5px] text-muted">{t('take.form.noCapacity')}</small> : null}
      </div>

      <Field label={t('take.form.promised')} name="promisedOn" error={errors.promisedOn} hint={t('take.form.promisedHint')} className="max-w-[220px]">
        {(field) => (
          <input
            {...field}
            type="date"
            name="promisedOn"
            value={promised}
            min={today}
            onChange={(e) => setPromisedTyped(e.currentTarget.value)}
            dir="ltr"
            className={INPUT}
          />
        )}
      </Field>
      {eid ? <EidLine eid={eid} today={today} promised={promised} /> : null}

      <div className="flex flex-wrap gap-2">
        <Toggle name="fitting" checked={fitting} onChange={setFitting}>
          {t('take.form.fitting')}
        </Toggle>
        <Toggle name="delivery" checked={delivery} onChange={setDelivery}>
          {t('take.form.delivery')}
        </Toggle>
      </div>
      {fitting ? (
        <div className="flex flex-wrap items-start gap-3">
          <Field label={t('take.form.fittingDay')} name="fittingDay" error={errors.fittingDay} hint={t('take.form.fittingHint')} className="w-[200px]">
            {(field) => (
              <input
                {...field}
                type="date"
                name="fittingDay"
                value={fittingDay}
                min={today}
                max={promised}
                onChange={(e) => setFittingDayTyped(e.currentTarget.value)}
                dir="ltr"
                className={INPUT}
              />
            )}
          </Field>
          <Field label={t('take.form.fittingTime')} name="fittingTime" className="w-[140px]">
            {(field) => (
              <input
                {...field}
                type="time"
                name="fittingTime"
                value={fittingTime}
                step={900}
                onChange={(e) => setFittingTime(e.currentTarget.value)}
                dir="ltr"
                className={INPUT}
              />
            )}
          </Field>
        </div>
      ) : null}
      {delivery ? (
        <Field label={t('take.form.deliveryNote')} name="deliveryNote" error={errors.deliveryNote} optional className="max-w-[520px]">
          {(field) => <input {...field} name="deliveryNote" defaultValue={sent?.deliveryNote ?? ''} maxLength={DELIVERY_NOTE_MAX} autoComplete="off" className={INPUT} />}
        </Field>
      ) : null}

      {branches.length > 1 ? (
        <Field label={t('take.form.branch')} name="branchId" error={errors.branchId} hint={t('take.form.branchHint')} className="max-w-[320px]">
          {(field) => (
            <select {...field} name="branchId" defaultValue={sent?.branchId ?? branchId ?? undefined} className={`${INPUT} cursor-pointer`}>
              {branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          )}
        </Field>
      ) : (
        <>
          <input type="hidden" name="branchId" value={branchId ?? ''} />
          {errors.branchId ? <ErrorText id="branch-error" error={errors.branchId} /> : null}
        </>
      )}

      <input type="hidden" name="shownTotal" value={price.total} />
      <FormMessage />
      {phone ? (
        <TakeFoot>
          <div className="flex items-baseline justify-between gap-3">
            <span className="text-[12.5px] text-muted">{t('take.form.total')}</span>
            <b className="text-2xl [font-variant-numeric:tabular-nums]">{piece.free ? t('free') : money(price.total)}</b>
          </div>
          <button type="submit" disabled={pending} aria-busy={pending || undefined} className="k-next">
            <Icon name="check" />
            {t('take.form.create')}
          </button>
        </TakeFoot>
      ) : (
        <div className="flex flex-wrap items-center gap-3 border-t border-line pt-3">
          <span className="text-lg font-bold [font-variant-numeric:tabular-nums]">{piece.free ? t('free') : money(price.total)}</span>
          <span className="flex-1" />
          <SubmitButton>
            <Icon name="check" />
            {t('take.form.create')}
          </SubmitButton>
        </div>
      )}
    </>
  );
}

/** What it is made from: one of the shop's cloths, the customer's own, or none of the shop's. */
function ClothFields({ offer, quantity }: { offer: ClothOffer; quantity: number }) {
  const t = useTranslations('orders.take.cloth');
  const locale = useLocale();
  const { state } = useActionForm();
  const sent = state.values;
  const errors = state.errors ?? {};
  const [from, setFrom] = useState(sent?.cloth ?? offer.first ?? '');
  const chosen = offer.cloths.find((c) => c.id === from);
  const need = formatMetres(offer.pieceCm * quantity, locale);
  const option = (c: ClothOffer['cloths'][number]) => (
    <option key={c.id} value={c.id}>
      {t('option', { name: localName(locale, c.nameAr, c.nameEn), free: formatMetres(c.freeCm, locale) })}
    </option>
  );
  const fitting = offer.cloths.filter((c) => c.fits);
  const others = offer.cloths.filter((c) => !c.fits);
  const short = chosen ? chosen.makes < quantity : false;
  let hint: string | null = null;
  if (chosen) {
    if (short) hint = t('short', { need, count: chosen.makes });
    else if (chosen.inOneLot < quantity) hint = t('lots', { need });
    else hint = t('enough', { need, free: formatMetres(chosen.freeCm, locale) });
  } else if (from === 'none') hint = t('noneHint');
  return (
    <div className="flex flex-wrap items-start gap-3">
      <Field label={t('label')} name="cloth" error={errors.cloth} hint={hint && short ? <b className="font-semibold text-late">{hint}</b> : hint} className="w-full max-w-[420px]">
        {(field) => (
          <select {...field} name="cloth" defaultValue={from} onChange={(e) => setFrom(e.currentTarget.value)} className={`${INPUT} cursor-pointer`}>
            {offer.first ? null : <option value="">{t('choose')}</option>}
            {fitting.length ? <optgroup label={t('fits')}>{fitting.map(option)}</optgroup> : null}
            {fitting.length && others.length ? <optgroup label={t('others')}>{others.map(option)}</optgroup> : others.map(option)}
            <option value="own">{t('own')}</option>
            <option value="none">{t('none')}</option>
          </select>
        )}
      </Field>
      {from === 'own' ? (
        <>
          <Field label={t('ownWhat')} name="ownWhat" error={errors.ownWhat} hint={t('ownWhatHint')} className="w-[260px]">
            {(field) => <input {...field} name="ownWhat" defaultValue={sent?.ownWhat ?? ''} maxLength={OWN_CLOTH_MAX} autoComplete="off" className={INPUT} />}
          </Field>
          <Field label={t('ownMetres')} name="ownMetres" error={errors.ownMetres} hint={t('ownMetresHint', { need })} className="w-[170px]">
            {(field) => <input {...field} name="ownMetres" defaultValue={sent?.ownMetres ?? ''} inputMode="decimal" dir="ltr" autoComplete="off" maxLength={8} className={INPUT} />}
          </Field>
        </>
      ) : null}
    </div>
  );
}

/** A label above its control, with a hint and the server's error; the control gets the ids. */
function Field({
  label,
  name,
  error,
  hint,
  optional,
  className,
  children,
}: {
  label: ReactNode;
  name: string;
  error?: string;
  hint?: ReactNode;
  optional?: boolean;
  className?: string;
  children: (field: { id: string; 'aria-invalid'?: true; 'aria-describedby'?: string }) => ReactNode;
}) {
  const tf = useTranslations('forms');
  const id = useId();
  const describedBy = [hint ? `${id}-hint` : null, error ? `${id}-error` : null].filter(Boolean).join(' ') || undefined;
  return (
    <div className={`flex min-w-0 flex-col gap-1 ${className ?? ''}`} data-field={name}>
      <label htmlFor={id} className="text-xs font-semibold text-muted">
        {label}
        {optional ? <span className="font-normal"> ({tf('optional')})</span> : null}
      </label>
      {children({ id, 'aria-invalid': error ? true : undefined, 'aria-describedby': describedBy })}
      {hint ? (
        <p id={`${id}-hint`} className="m-0 text-[12.5px] text-muted">
          {hint}
        </p>
      ) : null}
      <ErrorText id={`${id}-error`} error={error} />
    </div>
  );
}

function ErrorText({ id, error }: { id: string; error?: string }) {
  if (!error) return null;
  return (
    <p id={id} className="m-0 text-[12.5px] font-semibold text-bad">
      {error}
    </p>
  );
}

/** A choice that is on or off, as the prototype's pill buttons (`.ck`). */
function Toggle({ name, checked, onChange, children }: { name: string; checked: boolean; onChange: (on: boolean) => void; children: ReactNode }) {
  return (
    <label
      className={`relative inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-full border border-line bg-surface px-3 font-semibold has-checked:border-ink has-checked:bg-ink has-checked:text-bg max-wide:min-h-11 ${FOCUS}`}
    >
      <input type="checkbox" name={name} checked={checked} onChange={(e) => onChange(e.currentTarget.checked)} className={COVER} />
      {checked ? <Icon name="check" size={16} /> : null}
      {children}
    </label>
  );
}

/** One of a few choices, of which exactly one is taken. */
function Pick({ name, value, checked, onPick, children }: { name: string; value: string; checked: boolean; onPick: (value: string) => void; children: ReactNode }) {
  return (
    <label
      className={`relative inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-full border border-line bg-surface px-3 font-semibold has-checked:border-ink has-checked:bg-ink has-checked:text-bg max-wide:min-h-11 ${FOCUS}`}
    >
      <input type="radio" name={name} value={value} checked={checked} onChange={() => onPick(value)} className={COVER} />
      {children}
    </label>
  );
}

function Row({ term, value, total = false }: { term: ReactNode; value: ReactNode; total?: boolean }) {
  return (
    <div className={`flex justify-between gap-4 border-b border-line py-2 last:border-b-0 ${total ? 'text-base font-bold' : ''}`}>
      <dt className={total ? '' : 'text-muted'}>{term}</dt>
      <dd className="m-0 text-end font-semibold [font-variant-numeric:tabular-nums]">{value}</dd>
    </div>
  );
}
