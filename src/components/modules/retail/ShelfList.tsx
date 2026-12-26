'use client';

import { useTranslations } from 'next-intl';
import { useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { INPUT } from '@/components/forms/CellField';
import { Card } from '@/components/ui/Card';
import { Icon } from '@/components/ui/Icon';
import { readCode } from '@/domain/modules/retail/item';
import { GOODS_GROUPS, type GoodsGroup } from '@/domain/modules/retail/ready';
import { searchKey } from '@/domain/search';
import { useScanner } from './useScanner';

export interface ShelfItem {
  id: string;
  group: GoodsGroup;
  name: string;
  /** Its names in both languages: it is found by either */
  names: string;
  /** Beside its name: what is so of all its sizes */
  note?: string | null;
  rows: { key: string; label: string | null; code: string | null; written: ReactNode; under?: string | null; field: ReactNode }[];
  /** Under its sizes: what one costs, typed once for all of them */
  extra?: { label: string; field: ReactNode };
}

const GRID = 'grid grid-cols-[minmax(0,1fr)_auto_110px] items-center gap-x-4 gap-y-1 py-1.5';
/** A list shorter than this is seen at once. */
const LONG = 7;
const FIELDS = 'input:not([type="hidden"])';

/**
 * The items of a branch by group, each size with what is written of it and a field for what is there or came. Enter goes
 * on to the next field instead of sending the form. With a scanner it goes back and forth: a barcode read wherever the
 * cursor is opens its size, and the figure typed there leads to the next barcode.
 */
export function ShelfList({ items, heads, groups }: { items: ShelfItem[]; heads: { name: string; written: string; counted: string }; /** By the group, its name */ groups: Record<GoodsGroup, string> }) {
  const t = useTranslations('retail.fields');
  const id = useId();
  const [typed, setTyped] = useState('');
  const find = useRef<HTMLInputElement>(null), list = useRef<HTMLDivElement>(null);
  const words = searchKey(typed).split(' ').filter(Boolean);
  const shown = (i: ShelfItem) => {
    const text = searchKey([i.names, ...i.rows.flatMap((r) => [r.label, r.code])].filter(Boolean).join(' '));
    return words.every((w) => text.includes(w));
  };
  const byCode = (codes: readonly (string | null)[]) => items.flatMap((i) => i.rows).find((r) => r.code !== null && codes.includes(r.code));
  const go = (row: { key: string }) => [...(list.current?.querySelectorAll<HTMLElement>('[data-row]') ?? [])].find((x) => x.dataset.row === row.key)?.querySelector<HTMLInputElement>(FIELDS)?.focus();
  const again = () => {
    find.current?.focus();
    find.current?.select();
  };
  useScanner((codes) => {
    const row = byCode(codes.map(readCode));
    if (!row && !find.current) return;
    // Its row may be one that what was looked for before hides.
    flushSync(() => setTyped(row?.code ?? codes.at(-1) ?? ''));
    if (row) go(row);
    else again();
  });
  const open = (e: KeyboardEvent) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    const row = byCode([readCode(typed)]) ?? (words.length ? items.find(shown)?.rows[0] : undefined);
    if (row) go(row);
    else if (words.length) again();
  };
  const next = (e: KeyboardEvent) => {
    if (e.key !== 'Enter' || !(e.target instanceof HTMLInputElement)) return;
    e.preventDefault();
    if (words.length) return again();
    const fields = [...(list.current?.querySelectorAll<HTMLInputElement>(FIELDS) ?? [])];
    (fields[fields.indexOf(e.target) + 1] ?? e.target.form?.querySelector<HTMLButtonElement>('button[type="submit"]'))?.focus();
  };
  return (
    <>
      {items.length >= LONG || items.some((i) => i.rows.some((r) => r.code)) ? (
        <div className="flex flex-col gap-1">
          <label htmlFor={`${id}-find`} className="text-xs font-semibold text-muted">{t('findOnShelf')}</label>
          <span className="relative flex max-w-[420px] items-center max-wide:max-w-none">
            <Icon name="search" className="pointer-events-none absolute start-3 text-muted" />
            <input ref={find} id={`${id}-find`} type="search" value={typed} onChange={(e) => setTyped(e.currentTarget.value)} onKeyDown={open} autoComplete="off" enterKeyHint="search" className={`${INPUT} ps-10`} />
          </span>
          <p role="status" className={items.some(shown) ? 'sr-only' : 'm-0 text-muted'}>{items.some(shown) ? '' : t('nothingFound')}</p>
        </div>
      ) : null}
      <div ref={list} onKeyDown={next} className="flex flex-col gap-4">
        {GOODS_GROUPS.map((g) => {
          const own = items.filter((i) => i.group === g);
          return own.length ? (
            // What isn't found is only hidden: a figure typed in it stays, and is saved.
            <div key={g} hidden={!own.some(shown)}>
              <Card title={groups[g]} titleId={`${id}-${g}`}>
                <div aria-hidden="true" className={`${GRID} border-b border-line text-xs font-semibold text-muted`}>
                  <span>{heads.name}</span>
                  <span className="text-end">{heads.written}</span>
                  <span>{heads.counted}</span>
                </div>
                <ul className="m-0 flex list-none flex-col p-0">
                  {own.map((i) => {
                    const [only] = i.rows, one = i.rows.length === 1 && only?.label === null;
                    return (
                      <li key={i.id} hidden={!shown(i)} className="border-b border-line py-2 last:border-b-0">
                        {one ? null : (
                          <span className="flex flex-wrap items-baseline gap-x-2">
                            <b className="min-w-0">{i.name}</b>
                            {i.note ? <small className="text-[12.5px] text-muted">{i.note}</small> : null}
                          </span>
                        )}
                        <ul className="m-0 flex list-none flex-col p-0">
                          {i.rows.map((r) => (
                            <li key={r.key} data-row={r.key} className={GRID}>
                              <span className={one ? 'min-w-0' : 'min-w-0 ps-3 text-muted'}>
                                {one ? <b>{i.name}</b> : r.label}
                                {r.under || (one && i.note) ? <small className="block text-[12.5px] font-normal text-muted">{r.under || i.note}</small> : null}
                              </span>
                              <span className="text-end [font-variant-numeric:tabular-nums]"><span className="sr-only">{heads.written} </span>{r.written}</span>
                              {r.field}
                            </li>
                          ))}
                          {i.extra ? (
                            <li className={GRID}>
                              <span aria-hidden="true" className={`col-span-2 min-w-0 text-[12.5px] text-muted ${one ? '' : 'ps-3'}`}>{i.extra.label}</span>
                              {i.extra.field}
                            </li>
                          ) : null}
                        </ul>
                      </li>
                    );
                  })}
                </ul>
              </Card>
            </div>
          ) : null;
        })}
      </div>
    </>
  );
}
