'use client';

import { useLocale, useTranslations } from 'next-intl';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { Note } from '@/components/ui/Note';
import {
  buttonHex,
  colourHex,
  isCustomColour,
  OPTION_GROUPS,
  threadCode,
  trimHex,
  usesTrimColour,
  type DesignPrice,
  type DesignSpec,
  type ShopCatalog,
} from '@/domain/catalog';
import { formatMoney } from '@/i18n/format';
import { colourName, priceLineName } from './text';

/** The design as codes (dzSpecRows): what the customer approves and the workshop reads. */
export function SpecRows({ spec, child, catalog, compact = false }: { spec: DesignSpec; child: boolean; catalog: ShopCatalog; /** Two columns where there is room, tighter rows */ compact?: boolean }) {
  const t = useTranslations('studio');
  const tc = useTranslations('catalog');
  const swatch = (hex: string) => <span aria-hidden="true" className="inline-block size-3 flex-none rounded-full border border-line align-[-1px]" style={{ background: hex }} />;
  const rows: { term: string; value: ReactNode }[] = [
    { term: t('spec.garment'), value: tc(child && catalog.kidThobe !== null ? 'garments.kid_thobe' : 'garments.thobe') },
    { term: t('spec.cloth'), value: tc(`cloths.${spec.cloth}`) },
    {
      term: t('spec.colourCode'),
      value: (
        <>
          {swatch(colourHex(spec.colour))} <bdi dir="ltr">{isCustomColour(spec.colour) ? `${t('spec.custom')} ${spec.colour}` : spec.colour}</bdi>
          {isCustomColour(spec.colour) ? null : (
            <>
              {' · '}
              <bdi dir="ltr">{colourHex(spec.colour)}</bdi> · {colourName(tc, spec.colour)}
            </>
          )}
        </>
      ),
    },
    { term: t('spec.weave'), value: tc(`patterns.${spec.pattern}`) },
    ...OPTION_GROUPS.map((g) => ({ term: tc(`groups.${g}`), value: tc(`options.${g}.${spec.options[g]}` as Parameters<typeof tc>[0]) })),
    {
      term: t('spec.buttons'),
      value: (
        <>
          {swatch(buttonHex(spec.button))} <bdi dir="ltr">{spec.button}</bdi> · {tc(`buttons.${spec.button}`)}
        </>
      ),
    },
  ];
  if (usesTrimColour(spec)) {
    rows.push({
      term: t('spec.trimColour'),
      value: (
        <>
          {swatch(trimHex(spec.trimColour))} <bdi dir="ltr">{spec.trimColour}</bdi> · {tc(`trimColours.${spec.trimColour}`)}
        </>
      ),
    });
  }
  rows.push({
    term: t('spec.thread'),
    value: (
      <>
        <bdi dir="ltr">{threadCode(spec.colour)}</bdi> · {t('spec.threadMatched')}
      </>
    ),
  });
  if (spec.monogram) rows.push({ term: t('spec.monogram'), value: <bdi>{spec.monogram}</bdi> });

  return (
    <dl className={compact ? 'm-0 gap-x-6 min-[1100px]:columns-2' : 'm-0 flex flex-col'}>
      {rows.map((r) => (
        <div key={r.term} className={`flex justify-between gap-4 border-b border-line ${compact ? 'break-inside-avoid py-1.5 text-[13.5px]' : 'py-2 last:border-b-0'}`}>
          <dt className="text-muted">{r.term}</dt>
          <dd className="m-0 text-end font-semibold">{r.value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** The price lines and the total, VAT included (dzLines). */
export function PriceList({ price, approved, canSetPrices }: { price: DesignPrice | null; approved: boolean; canSetPrices: boolean }) {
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
          <dt>{t('price.total')}</dt>
          <dd className="m-0 text-end [font-variant-numeric:tabular-nums]">{formatMoney(price.total, locale)}</dd>
        </div>
      </dl>
      {approved ? <p className="m-0 text-[12.5px] text-muted">{t('price.approvedAt')}</p> : null}
    </div>
  );
}
