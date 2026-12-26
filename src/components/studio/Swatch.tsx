import type { ReactNode } from 'react';
import { colourHex, type DesignSpec } from '@/domain/catalog';
import { localName } from '@/i18n/text';

/** The studio's cloth that something is, for its colour; null for one that isn't the studio's. */
type Look = Pick<DesignSpec, 'colour'> | null;

const PLAIN = 'repeating-linear-gradient(135deg, var(--idle-bg) 0 3px, var(--surface) 3px 6px)';
/** The colour a cloth is shown in: the studio's, or hatching for one that isn't the studio's. */
export const clothColour = (studio: Look): string => (studio ? colourHex(studio.colour) : PLAIN);

/** A cloth's colour beside its name (the prototype's `.sw`). */
export function Swatch({ studio, large = false }: { studio: Look; large?: boolean }) {
  return <span aria-hidden="true" className={`inline-block flex-none border border-ink/20 ${large ? 'size-[34px] rounded-lg' : 'size-4 rounded'}`} style={{ background: clothColour(studio) }} />;
}

/** A cloth with its colour, its name and a line under them. */
export function ClothName({ cloth, locale, sub }: { cloth: { nameAr: string; nameEn: string | null; studio: Look }; locale: string; sub?: ReactNode }) {
  return (
    <span className="flex min-w-0 items-start gap-2">
      <span className="mt-0.5 flex-none">
        <Swatch studio={cloth.studio} />
      </span>
      <span className="flex min-w-0 flex-col">
        <bdi className="[overflow-wrap:anywhere]">{localName(locale, cloth.nameAr, cloth.nameEn)}</bdi>
        {sub ? <small className="text-[12.5px] font-normal text-muted">{sub}</small> : null}
      </span>
    </span>
  );
}
