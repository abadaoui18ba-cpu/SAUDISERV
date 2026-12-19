import type { ChipTone } from '@/components/ui/Chip';
import { isCustomColour, type DesignSpec, type PriceLine } from '@/domain/catalog';
import type { DesignStatus } from '@/domain/design';

/**
 * Names of a design's choices, the same on the server and in the browser. `t` reads the
 * `catalog` messages (typed translators of that namespace fit); the codes stay as they are,
 * since the workshop works from them.
 */
type CatalogT = (key: never) => string;
const name = (t: CatalogT, key: string) => t(key as never);

/** A card colour's name, or a brought colour's hex code. */
export function colourName(t: CatalogT, colour: string): string {
  return isCustomColour(colour) ? colour : name(t, `colours.${colour}`);
}

/** The prototype's design name (dzName): "Thobe · Soft white". */
export function designName(t: CatalogT, spec: DesignSpec | null): string {
  return spec ? `${name(t, 'garments.thobe')} · ${colourName(t, spec.colour)}` : name(t, 'garments.thobe');
}

/** The prototype's status chips (DST). */
export const STATUS_TONE: Record<DesignStatus, ChipTone> = { draft: 'idle', sent: 'late', approved: 'good', changes: 'bad' };

/** What a price line is, as the prototype's price list names it (dzLines). */
export function priceLineName(t: CatalogT, line: PriceLine, monogram: (text: string) => string): string {
  switch (line.kind) {
    case 'garment':
      return name(t, `garments.${line.garment}`);
    case 'cloth':
      return name(t, `cloths.${line.cloth}`);
    case 'option':
      return name(t, `options.${line.group}.${line.option}`);
    case 'pattern':
      return name(t, `patterns.${line.pattern}`);
    case 'monogram':
      return monogram(line.text);
  }
}

/** An extra charge as the studio's choices show it: "+15", "+12.5" (riyals, Latin digits). */
export function extraText(halalas: number): string {
  return `+${new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 }).format(halalas / 100)}`;
}
