'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useId, useState } from 'react';
import { parsePrice } from '@/domain/catalog';
import { vatIncluded } from '@/domain/order';
import { formatMoney } from '@/i18n/format';
import { LETTER_GROUPS, matchName, namePieces, SEARCH_FIRST, SEARCH_NAMES } from './content';
import s from './landing.module.css';

/** Type a total with VAT: the VAT inside it and the amount before it, to the halala (vatIncluded, as on invoices). */
export function VatDemo({ percent }: { percent: number }) {
  const t = useTranslations('landing.rules.vat');
  const locale = useLocale();
  const id = useId();
  const [typed, setTyped] = useState('460');
  const total = parsePrice(typed);
  const vat = total === null ? null : vatIncluded(total);
  const shown = (halalas: number | null) => (halalas === null ? '—' : formatMoney(halalas, locale));

  return (
    <>
      <label htmlFor={id} className={s.fieldName}>
        {t('total')}
      </label>
      <input
        id={id}
        className={`${s.field} ${s.figure}`}
        inputMode="decimal"
        autoComplete="off"
        dir="ltr"
        value={typed}
        aria-invalid={total === null || undefined}
        onChange={(e) => setTyped(e.target.value)}
      />
      <dl className={s.out} aria-live="polite">
        <div>
          <dt>{t('before')}</dt>
          <dd className={s.value}>{shown(total === null || vat === null ? null : total - vat)}</dd>
        </div>
        <div>
          <dt>{t('formula', { percent, base: 100 + percent })}</dt>
          <dd className={s.value}>{shown(vat)}</dd>
        </div>
      </dl>
    </>
  );
}

/** The customer search's Arabic matching, on seven sample names: each typed word must appear, however it was spelled. */
export function SearchDemo() {
  const t = useTranslations('landing.rules.search');
  const id = useId();
  const [query, setQuery] = useState<string>(SEARCH_FIRST);
  const results = SEARCH_NAMES.map((name) => ({ name, runs: matchName(name, query) }));
  const count = results.filter((r) => r.runs).length;

  return (
    <>
      <ul className={s.groups} aria-label={t('groups')} lang="ar" dir="rtl">
        {LETTER_GROUPS.map((group) => (
          <li key={group}>{group}</li>
        ))}
      </ul>
      <label htmlFor={id} className={s.fieldName}>
        {t('label')}
      </label>
      <input id={id} className={s.field} type="search" autoComplete="off" lang="ar" dir="rtl" value={query} onChange={(e) => setQuery(e.target.value)} />
      <ul className={s.hits} lang="ar" dir="rtl">
        {results.map(({ name, runs }) => (
          <li key={name} data-hit={runs ? '' : undefined}>
            {namePieces(name, runs).map((piece, i) => (piece.hit ? <mark key={i}>{piece.text}</mark> : piece.text))}
          </li>
        ))}
      </ul>
      <p className={s.found} aria-live="polite">
        {query.trim() ? t('found', { count }) : ''}
      </p>
    </>
  );
}
