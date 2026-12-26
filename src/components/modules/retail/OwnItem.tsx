'use client';

import { useTranslations } from 'next-intl';
import { startTransition, useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { FieldError, INPUT } from '@/components/forms/CellField';
import { IDLE, type FormState } from '@/components/forms/state';
import { useServerAction } from '@/components/forms/useServerAction';
import { Button } from '@/components/ui/Button';
import { seemsCode } from '@/domain/modules/retail/item';

/** What the server says of an item added at the till: `size` is what goes in the basket. */
export type OwnState = FormState & { size?: string };
export type AddOwn = (state: OwnState, data: FormData) => Promise<OwnState>;

interface Typed {
  nameAr: string;
  price: string;
  /** The barcode it was scanned by; null when it was looked for by its name */
  code: string | null;
}

/** What was looked for and isn't there, as the new item's own: its barcode when it reads like one, else its name. */
export const typedAs = (looked: string): Typed => (seemsCode(looked) ? { nameAr: '', price: '', code: looked.trim() } : { nameAr: looked.replace(/\s+/g, ' ').trim(), price: '', code: null });

/**
 * Something being sold that isn't in the list (decision 501): the owner types its name and its price, it goes in the
 * basket, and it is one of the shop's items from then on. It stands inside the sale's own form, so it is sent by hand.
 */
export function OwnItem({ add, vat, start, onAdded, onClose }: { add: AddOwn; vat: boolean; start: Typed; onAdded: (size: string, name: string) => void; onClose: () => void }) {
  const t = useTranslations('retail.fields'), tf = useTranslations('forms');
  const id = useId();
  const box = useRef<HTMLDivElement>(null);
  const [typed, setTyped] = useState(start);
  const [state, dispatch, pending] = useServerAction<OwnState>(async (before, data) => {
    const answer = await add(before, data);
    if (answer.size) onAdded(answer.size, typed.nameAr);
    return answer;
  }, IDLE);
  useEffect(() => {
    if (state.status === 'error') box.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [state]);

  const send = () => {
    if (pending) return;
    const data = new FormData();
    for (const [name, value] of Object.entries(typed)) data.set(name, value ?? '');
    startTransition(() => dispatch(data));
  };
  // Enter goes on to what is still to be typed, then adds it: the sale around it isn't sent.
  const enter = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    const missing = (['nameAr', 'price'] as const).find((name) => !typed[name].trim() && e.currentTarget.id !== `${id}-${name}`);
    if (missing) document.getElementById(`${id}-${missing}`)?.focus();
    else send();
  };
  const field = (name: keyof Typed, label: string, props: { className?: string; focus?: boolean; money?: boolean; max: number }) => {
    const error = state.errors?.[name];
    return (
      <span className={`flex min-w-0 flex-col gap-1 ${props.className ?? ''}`}>
        <label htmlFor={`${id}-${name}`} className="text-xs font-semibold text-muted">{label}</label>
        <input id={`${id}-${name}`} value={typed[name] ?? ''} onChange={(e) => setTyped({ ...typed, [name]: e.currentTarget.value })} onKeyDown={enter} {...(name === 'code' ? { 'data-code': '', onFocus: (e) => e.currentTarget.select() } : {})} autoFocus={props.focus} autoComplete="off" maxLength={props.max} {...(props.money ? { inputMode: 'decimal', dir: 'ltr' } : {})} aria-invalid={error ? true : undefined} aria-describedby={error ? `${id}-${name}-error` : undefined} className={INPUT} />
        <FieldError id={`${id}-${name}-error`} error={error} />
      </span>
    );
  };
  return (
    <div ref={box} role="group" aria-labelledby={`${id}-title`} className="flex flex-col gap-3 rounded-lg border border-line bg-surface-2 p-3">
      <p className="m-0"><b id={`${id}-title`} className="block">{t('other')}</b><span className="text-[12.5px] text-muted">{t('ownLead')}</span></p>
      <div className="flex flex-wrap items-start gap-3">
        {field('nameAr', t('nameAr'), { className: 'flex-[2_1_180px]', focus: !typed.nameAr, max: 100 })}
        {field('price', t(vat ? 'priceVat' : 'price'), { className: 'flex-[1_1_130px]', focus: Boolean(start.nameAr), money: true, max: 12 })}
        {typed.code === null ? null : field('code', t('code'), { className: 'flex-[1_1_160px]', max: 60 })}
      </div>
      {state.status === 'error' && !Object.keys(state.errors ?? {}).length ? <p role="alert" className="m-0 font-semibold text-bad">{state.message}</p> : null}
      <div className="flex flex-wrap gap-2">
        <Button variant="primary" size="sm" onClick={send} aria-disabled={pending}>{t('ownAdd')}</Button>
        <Button variant="quiet" size="sm" onClick={onClose}>{tf('cancel')}</Button>
      </div>
    </div>
  );
}
