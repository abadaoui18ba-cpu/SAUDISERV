'use client';

import { useLocale, useTranslations } from 'next-intl';
import Link from 'next/link';
import { Fragment } from 'react';
import { Note } from '@/components/ui/Note';
import type { DesignPrice, DesignSpec } from '@/domain/catalog';
import { formatMoney } from '@/i18n/format';
import { specLines } from './spec-lines';
import { priceLineName } from './text';

/** The design as codes (dzSpecRows): what the customer approves and the workshop reads. */
export function SpecRows({
  spec,
  kid,
  compact = false,
}: {
  spec: DesignSpec;
  /** Named as a boy's thobe (asKidThobe) */
  kid: boolean;
  /** Two columns where there is room, tighter rows */
  compact?: boolean;
}) {
  const t = useTranslations('studio');
  const tc = useTranslations('catalog');
  return (
    <dl className={compact ? 'm-0 gap-x-6 min-[1100px]:columns-2' : 'm-0 flex flex-col'}>
      {specLines(t, tc, spec, kid).map((r) => (
        <div key={r.term} className={`flex justify-between gap-4 border-b border-line ${compact ? 'break-inside-avoid py-1.5 text-[13.5px]' : 'py-2 last:border-b-0'}`}>
          <dt className="text-muted">{r.term}</dt>
          <dd className="m-0 text-end font-semibold">
            {r.swatch ? (
              <>
                <span aria-hidden="true" className="inline-block size-3 flex-none rounded-full border border-line align-[-1px]" style={{ background: r.swatch }} />{' '}
              </>
            ) : null}
            {r.parts.map((part, i) => (
              <Fragment key={i}>
                {i > 0 ? ' · ' : null}
                {part.kind === 'code' ? <bdi dir="ltr">{part.text}</bdi> : part.kind === 'typed' ? <bdi>{part.text}</bdi> : part.text}
              </Fragment>
            ))}
          </dd>
        </div>
      ))}
    </dl>
  );
}

/** The price lines and the total, VAT included (dzLines). */
export function PriceList({ price, vat, approved, canSetPrices }: { price: DesignPrice | null; vat: boolean; approved: boolean; canSetPrices: boolean }) {
  const t = useTranslations('studio');
  const tc = useTranslations('catalog');
  const locale = useLocale();
  if (!price) {
    return (
      <Note tone="late" icon="alert">
        {t('price.none')}
        {canSetPrices ? (
          <>
            {' '}
            <Link href="/settings/catalog" className="text-inherit underline underline-offset-4">
              {t('price.setPrices')}
            </Link>
          </>
        ) : null}
      </Note>
    );
  }
  return (
    <div className="flex flex-col gap-1">
      <dl className="m-0 flex flex-col">
        {price.lines.map((line, i) => (
          <div key={i} className="flex justify-between gap-4 border-b border-line py-2">
            <dt className="text-muted">{priceLineName(tc, line, (text) => t('price.monogram', { text }))}</dt>
            <dd className="m-0 text-end font-semibold [font-variant-numeric:tabular-nums]">{formatMoney(line.amount, locale)}</dd>
          </div>
        ))}
        <div className="flex justify-between gap-4 py-2 text-base font-bold">
          <dt>{t(vat ? 'price.total' : 'price.totalPlain')}</dt>
          <dd className="m-0 text-end [font-variant-numeric:tabular-nums]">{formatMoney(price.total, locale)}</dd>
        </div>
      </dl>
      {approved ? <p className="m-0 text-[12.5px] text-muted">{t('price.approvedAt')}</p> : null}
    </div>
  );
}
