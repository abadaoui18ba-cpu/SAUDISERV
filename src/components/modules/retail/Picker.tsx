'use client';

import { useTranslations } from 'next-intl';
import { useId, useRef, useState, type KeyboardEvent } from 'react';
import { flushSync } from 'react-dom';
import { FieldError, INPUT } from '@/components/forms/CellField';
import { Button, iconButtonClass } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import { amountOf, parseGoods, readCode, sizeName, SOLD_MAX } from '@/domain/modules/retail/item';
import { GOODS_GROUPS, type GoodsGroup } from '@/domain/modules/retail/ready';
import { searchKey } from '@/domain/search';
import { formatMetres, formatMoney } from '@/i18n/format';
import { isolate, localName } from '@/i18n/text';
import type { OnSale } from '@/server/modules/retail/sell';
import { OwnItem, typedAs, type AddOwn } from './OwnItem';
import { useScanner } from './useScanner';

/* What a customer buys, chosen from the shop's items or read by a barcode scanner, and the basket it goes in: for a sale, and for what somebody takes instead of what they brought back. */

type Size = OnSale['sizes'][number];

export interface Found {
  good: OnSale;
  size: Size;
}

/** Every size on sale, by its id. */
export function sizesById(goods: readonly OnSale[]): Map<string, Found> {
  return new Map(goods.flatMap((good) => good.sizes.map((size) => [size.id, { good, size }] as const)));
}

export const goodName = (f: Found, locale: string): string => {
  const { nameAr, nameEn } = sizeName(f.good, f.size.label);
  return isolate(localName(locale, nameAr, nameEn));
};

/** What is left of a size on this branch's shelf: a scale isn't asked of it, only said. */
function useLeft(locale: string) {
  const t = useTranslations('retail.fields');
  return ({ good, size }: Found) => (!size.known ? t('leftUnknown') : size.has <= 0 ? t('leftNone') : t('left', { amount: good.unit === 'metre' ? formatMetres(size.has, locale) : String(size.has) }));
}

export function Picker({ goods, groups, onPick, locale, own, start = '' }: {
  goods: readonly OnSale[];
  /** By the group, its name */
  groups: Record<GoodsGroup, string>;
  onPick: (sizeId: string) => void;
  locale: string;
  /** The owner's: an item that isn't there is named and priced here */
  own: { add: AddOwn; vat: boolean } | null;
  /** What is searched for as it opens */
  start?: string;
}) {
  const t = useTranslations('retail.fields');
  const id = useId();
  const left = useLeft(locale);
  const [typed, setTyped] = useState(start);
  const [group, setGroup] = useState<GoodsGroup | null>(null);
  const [said, setSaid] = useState<{ text: string; bad: boolean } | null>(null);
  const [adding, setAdding] = useState(false);
  const search = useRef<HTMLInputElement>(null);
  const words = searchKey(typed).split(' ').filter(Boolean);
  const has = (good: OnSale, size: Size) => {
    const text = searchKey([good.nameAr, good.nameEn, size.label, size.code].filter(Boolean).join(' '));
    return words.every((w) => text.includes(w));
  };
  const present = GOODS_GROUPS.filter((g) => goods.some((x) => x.group === g));
  const shown = goods.filter((g) => (words.length ? g.sizes.some((s) => has(g, s)) : !group || g.group === group));

  const pick = (good: OnSale, size: Size) => {
    onPick(size.id);
    setSaid({ text: t('added', { item: goodName({ good, size }, locale) }), bad: false });
  };
  const byCode = (codes: readonly (string | null)[]) => goods.flatMap((good) => good.sizes.map((size) => ({ good, size }))).find(({ size }) => size.code !== null && codes.includes(size.code));
  /** No item has it: it is left to be read, and the next one typed takes its place. */
  const unknown = (code: string) => {
    setSaid({ text: t('noCode', { code: isolate(code) }), bad: true });
    search.current?.select();
  };
  // A barcode read wherever the cursor is: its item goes in the basket, once for each time it is read.
  useScanner((codes) => {
    const found = byCode(codes.map(readCode));
    flushSync(() => setTyped(found ? '' : (codes.at(-1) ?? '')));
    if (found) pick(found.good, found.size);
    else unknown(codes.at(-1) ?? '');
  });
  // Typed by hand, or by a scanner too slow to be told from one: Enter doesn't send the form.
  const enter = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    const code = readCode(typed);
    if (!code) return;
    const scanned = byCode([code]);
    const only = shown.length === 1 && shown[0]!.sizes.filter((s) => has(shown[0]!, s)).length === 1 ? { good: shown[0]!, size: shown[0]!.sizes.find((s) => has(shown[0]!, s))! } : null;
    const found = scanned ?? only;
    if (found) {
      pick(found.good, found.size);
      setTyped('');
    } else if (/\d/.test(code)) unknown(typed.trim());
  };

  return (
    <div className="flex min-w-0 flex-col gap-3">
      <div className="flex flex-col gap-1">
        <label htmlFor={`${id}-search`} className="text-xs font-semibold text-muted">{t('search')}</label>
        <span className="relative flex items-center">
          <Icon name="search" className="pointer-events-none absolute start-3 text-muted" />
          <input ref={search} id={`${id}-search`} type="search" value={typed} onChange={(e) => { setTyped(e.currentTarget.value); setSaid(null); }} onKeyDown={enter} autoComplete="off" enterKeyHint="search" aria-describedby={`${id}-hint`} className={`${INPUT} ps-10`} />
        </span>
        <p id={`${id}-hint`} className="m-0 text-[12.5px] text-muted">{t('searchHint')}</p>
        <p role="status" className={`m-0 text-[12.5px] font-semibold ${said ? (said.bad ? 'text-bad' : 'text-good') : 'sr-only'}`}>{said?.text}</p>
      </div>
      {shown.length || adding ? null : <p className="m-0 text-muted">{t(own ? 'nothingFound' : 'nothingFoundDesk')}</p>}
      {own && adding ? (
        <OwnItem
          add={own.add}
          vat={own.vat}
          start={typedAs(shown.length ? '' : typed)}
          onClose={() => setAdding(false)}
          onAdded={(size, name) => {
            onPick(size);
            setAdding(false);
            setTyped('');
            setSaid({ text: t('added', { item: isolate(name) }), bad: false });
          }}
        />
      ) : own ? (
        <Button size="sm" className="self-start" onClick={() => setAdding(true)}><Icon name="plus" size={15} />{t('other')}</Button>
      ) : null}
      {present.length > 1 && !words.length ? (
        <div role="group" aria-label={t('groupsLabel')} className="flex flex-wrap gap-1.5">
          {[null, ...present].map((g) => (
            <button key={g ?? 'all'} type="button" onClick={() => setGroup(g)} aria-pressed={group === g} className="inline-flex min-h-[34px] cursor-pointer items-center rounded-full border border-line bg-surface px-3 text-[13px] font-semibold text-muted hover:text-ink aria-pressed:border-ink aria-pressed:bg-ink aria-pressed:text-surface max-wide:min-h-11">
              {g ? groups[g] : t('allGroups')}
            </button>
          ))}
        </div>
      ) : null}
      {shown.length ? (
        <ul className="m-0 grid list-none grid-cols-[repeat(auto-fill,minmax(min(100%,230px),1fr))] gap-2.5 p-0">
          {shown.map((good) => (
            <li key={good.id} className="flex flex-col gap-2 rounded-lg border border-line bg-surface p-3">
              <span className="flex items-baseline justify-between gap-3">
                <b className="min-w-0">{isolate(localName(locale, good.nameAr, good.nameEn))}</b>
                <span className="flex-none text-[13px] [font-variant-numeric:tabular-nums]">{good.unit === 'metre' ? t('perMetre', { price: formatMoney(good.price, locale) }) : formatMoney(good.price, locale)}</span>
              </span>
              <span className="flex flex-wrap gap-1.5">
                {good.sizes.filter((s) => !words.length || has(good, s)).map((size) => (
                  <button key={size.id} type="button" onClick={() => pick(good, size)} aria-label={t('add', { item: goodName({ good, size }, locale) })} className="inline-flex min-h-10 min-w-12 cursor-pointer flex-col items-center justify-center rounded-lg border border-line bg-surface-2 px-2.5 py-1 leading-tight hover:border-ink max-wide:min-h-11">
                    <b className="text-[13px]">{size.label ?? t('addOne')}</b>
                    <small className={`text-[11px] ${size.known && size.has <= 0 ? 'text-late' : 'text-muted'}`}>{left({ good, size })}</small>
                  </button>
                ))}
              </span>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

/** What was put in the basket: each size with how many, as typed. */
export interface Row {
  size: string;
  typed: string;
}

/** What a row holds, in pieces or centimetres; null when it isn't an amount. */
export function rowQuantity(row: Row, found: Found | undefined): number | null {
  if (!found) return null;
  const n = parseGoods(row.typed, found.good.unit);
  return n && n <= SOLD_MAX[found.good.unit] ? n : null;
}

/** The basket as the server reads it (readBasket()): a row that isn't right makes it refuse the whole of it. */
export const basketJson = (rows: readonly Row[], sizes: ReadonlyMap<string, Found>): string => JSON.stringify(rows.map((r) => ({ s: r.size, q: rowQuantity(r, sizes.get(r.size)) ?? 0 })));

/** A basket sent back by the server, as it was typed. */
export function typedRows(json: string | undefined): Row[] {
  try {
    const rows: unknown = JSON.parse(json ?? '[]');
    return Array.isArray(rows) ? rows.filter((r): r is Row => typeof r === 'object' && r !== null && typeof (r as Row).size === 'string' && typeof (r as Row).typed === 'string') : [];
  } catch {
    return [];
  }
}

/** One more of a size: its row's figure goes up, or it gets a row; metres are typed. */
export function addSize(rows: readonly Row[], sizeId: string, unit: 'piece' | 'metre'): Row[] {
  const there = rows.find((r) => r.size === sizeId);
  if (!there) return [...rows, { size: sizeId, typed: unit === 'metre' ? '' : '1' }];
  const n = parseGoods(there.typed, 'piece');
  return unit === 'metre' || n === null ? [...rows] : rows.map((r) => (r === there ? { ...r, typed: String(n + 1) } : r));
}

/** The basket's lines, each changed or taken out where it stands. */
export function BasketRows({ rows, sizes, onChange, empty, locale }: { rows: readonly Row[]; sizes: ReadonlyMap<string, Found>; onChange: (rows: Row[]) => void; empty: string; locale: string }) {
  const t = useTranslations('retail.fields');
  if (!rows.length) return <p className="m-0 text-muted">{empty}</p>;
  const change = (size: string, typed: string) => onChange(rows.map((r) => (r.size === size ? { ...r, typed } : r)));
  return (
    <ul className="m-0 flex list-none flex-col p-0">
      {rows.map((row) => {
        const found = sizes.get(row.size);
        if (!found) return null;
        const item = goodName(found, locale), metre = found.good.unit === 'metre', n = rowQuantity(row, found), wrong = row.typed.trim() !== '' && n === null, most = SOLD_MAX[found.good.unit];
        const over = wrong && (parseGoods(row.typed, found.good.unit) ?? 0) > most;
        const step = (by: number) => {
          const next = (parseGoods(row.typed, 'piece') ?? 0) + by;
          if (next < 1) onChange(rows.filter((r) => r.size !== row.size));
          else if (next <= SOLD_MAX.piece) change(row.size, String(next));
        };
        return (
          <li key={row.size} className="flex flex-col gap-1.5 border-b border-line py-2.5 last:border-b-0">
            <span className="flex items-baseline justify-between gap-3">
              <b className="min-w-0">{item}</b>
              <span className="flex-none font-semibold [font-variant-numeric:tabular-nums]">{n === null ? '—' : formatMoney(amountOf(found.good.price, n, found.good.unit), locale)}</span>
            </span>
            <span className="flex flex-wrap items-center gap-2">
              {metre ? null : <button type="button" onClick={() => step(-1)} aria-label={t('fewer', { item })} className={iconButtonClass()}><span aria-hidden="true" className="text-lg leading-none">−</span></button>}
              <input value={row.typed} onChange={(e) => change(row.size, e.currentTarget.value)} inputMode="decimal" dir="ltr" maxLength={7} autoComplete="off" aria-label={t(metre ? 'metres' : 'quantity', { item })} aria-invalid={wrong || undefined} className={`${INPUT} max-w-[84px] text-center`} />
              {metre ? <span className="text-muted">{t('metresUnit')}</span> : <button type="button" onClick={() => step(1)} aria-label={t('more', { item })} className={iconButtonClass()}><Icon name="plus" size={15} /></button>}
              <Button variant="quiet" size="sm" onClick={() => onChange(rows.filter((r) => r.size !== row.size))} aria-label={t('remove', { item })} className="ms-auto text-muted"><Icon name="x" size={15} /></Button>
            </span>
            {wrong ? <FieldError id={`${row.size}-wrong`} error={over ? t('mostSold', { amount: metre ? formatMetres(most, locale) : String(most) }) : t(metre ? 'wrongMetres' : 'wrongAmount')} /> : null}
            {n !== null && found.size.known && n > found.size.has ? (
              <small className="text-[12.5px] text-late">{t('tooFew', { amount: found.good.unit === 'metre' ? formatMetres(Math.max(0, found.size.has), locale) : String(Math.max(0, found.size.has)) })}</small>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}
