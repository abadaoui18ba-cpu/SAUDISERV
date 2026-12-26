import Link from 'next/link';
import type { ReactNode } from 'react';
import { Tape } from '@/components/orders/Tape';
import { clothColour } from '@/components/studio/Swatch';
import type { StudioCloth } from '@/domain/modules/stock/cloth';
import { formatMetres, formatMoney } from '@/i18n/format';
import { isolate } from '@/i18n/text';
import type { RollRow } from '@/server/modules/stock/cloths';
import type { StockT } from './text';

/** A roll seen from its end, in its cloth's colour (the prototype's `.roll .core`). */
export function RollEnd({ studio }: { studio: StudioCloth | null }) {
  return (
    <span aria-hidden="true" className="grid size-10 flex-none place-items-center rounded-full border border-ink/20" style={{ background: clothColour(studio) }}>
      <i className="size-2.5 rounded-full border border-ink/30 bg-surface" />
    </span>
  );
}

/** A roll of a cloth's page: how much is left of what came in, and what it still makes. */
export function RollStrip({ roll: r, studio, locale, t, action }: { roll: RollRow; studio: StudioCloth | null; locale: string; t: StockT; action?: ReactNode }) {
  const m = (cm: number) => formatMetres(cm, locale);
  const enough = r.makes === null || r.makes > 0;
  return (
    <li className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 border-b border-line py-3 first:pt-0 last:border-b-0 last:pb-0">
      <RollEnd studio={studio} />
      <span className="flex min-w-0 flex-col gap-1.5">
        <span className="flex flex-wrap items-baseline gap-x-2">
          <Link href={`/stock/rolls/${r.number}`} prefetch={false} className="font-bold text-inherit underline decoration-line underline-offset-[3px] hover:decoration-ink">
            {t('roll', { number: r.number })}
          </Link>
          <small className="text-[12.5px] text-muted">{r.lot ? t('lot', { lot: isolate(r.lot) }) : t('noLot')}</small>
        </span>
        <Tape value={r.leftCm / r.lengthCm} min={2} tone={enough ? undefined : 'late'} label={t('cloth.tapeRoll')} />
        <small className="text-[12.5px] text-muted">
          {[r.makes === null ? null : r.makes ? t('thobes', { count: r.makes }) : t('cloth.tooShort'), r.worth === null ? null : formatMoney(r.worth, locale)].filter(Boolean).join(' · ')}
        </small>
      </span>
      <span className="flex min-w-[72px] flex-col items-end gap-2 text-end">
        <span>
          <b className="block text-[17px] [font-variant-numeric:tabular-nums]">{m(r.leftCm)}</b>
          <small className="text-[12.5px] text-muted">{t('of', { length: isolate(m(r.lengthCm)) })}</small>
        </span>
        {action}
      </span>
    </li>
  );
}
