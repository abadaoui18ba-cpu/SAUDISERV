/**
 * The thobe catalog of the design studio (prototype/studio.js: OG, PRESET, CLOTH, COLS, TCOL,
 * BTN, PAT) and how a shop's own prices and switched-off choices apply to it.
 *
 * The codes are the product's: the realistic view is drawn from them and the workshop reads
 * them. Each shop sets its own prices and says what it doesn't offer (brief section 5). The
 * prototype's prices are invented and only seed the demo shop.
 */
import { toLatinDigits } from './phone';

/** The thobe's option groups, in the studio's order (the thobe's `grp` in SG). */
export const OPTION_GROUPS = ['collar', 'placket', 'ptip', 'cuff', 'pocket', 'side', 'hem', 'fit', 'trim'] as const;
export type OptionGroup = (typeof OPTION_GROUPS)[number];

/** The choices of each group (OG), in the studio's order. */
export const OPTIONS = {
  collar: ['saudi', 'stand', 'kuwaiti', 'qatari', 'emirati', 'omani'],
  placket: ['open', 'hidden', 'zip'],
  ptip: ['point', 'square'],
  cuff: ['plain', 'kabak', 'button', 'wide'],
  pocket: ['point', 'square', 'none'],
  side: ['two', 'phone', 'none'],
  hem: ['straight', 'slit'],
  fit: ['slim', 'regular', 'loose'],
  trim: ['none', 'tone', 'contrast'],
} as const satisfies Record<OptionGroup, readonly string[]>;

export type OptionOf<G extends OptionGroup> = (typeof OPTIONS)[G][number];
export type DesignOptions = { [G in OptionGroup]: OptionOf<G> };

/** A new design's options (TH0 in studio.js). */
export const DEFAULT_OPTIONS: DesignOptions = {
  collar: 'saudi',
  placket: 'open',
  ptip: 'point',
  cuff: 'plain',
  pocket: 'point',
  side: 'two',
  hem: 'straight',
  fit: 'regular',
  trim: 'none',
};

/** Cloths a thobe can be made of (the thobe's `cloths` in SG). */
export const CLOTHS = ['jp', 'sw', 'sat', 'wl', 'ln'] as const;
export type Cloth = (typeof CLOTHS)[number];

/** How much each cloth shines on the figure, 0 to 1 (CLOTH). */
export const CLOTH_GLOSS: Record<Cloth, number> = { jp: 0.1, sw: 0.15, sat: 0.75, wl: 0, ln: 0 };

/** The colour card (COLS): code and colour. Names are in the message files. */
export const COLOURS = [
  { code: 'W-01', hex: '#FAFAF7' },
  { code: 'W-02', hex: '#F3F2EC' },
  { code: 'C-11', hex: '#EDE6D3' },
  { code: 'C-12', hex: '#E7DBC0' },
  { code: 'C-14', hex: '#D2C1A0' },
  { code: 'G-21', hex: '#C9CBCF' },
  { code: 'G-23', hex: '#8D929B' },
  { code: 'G-26', hex: '#4A4D55' },
  { code: 'B-31', hex: '#CBD8E6' },
  { code: 'B-34', hex: '#55708F' },
  { code: 'B-36', hex: '#27304F' },
  { code: 'N-41', hex: '#B58D5A' },
  { code: 'N-43', hex: '#5B4334' },
  { code: 'N-45', hex: '#5A5F45' },
  { code: 'R-61', hex: '#5A1F2B' },
  { code: 'K-51', hex: '#17181C' },
] as const;
export type ColourCode = (typeof COLOURS)[number]['code'];

/** Button colours (BTN). */
export const BUTTONS = [
  { code: 'BT-01', hex: '#F5F5F0' },
  { code: 'BT-02', hex: '#E4D9BE' },
  { code: 'BT-05', hex: '#1B1B1F' },
  { code: 'BT-07', hex: '#C9A24B' },
  { code: 'BT-08', hex: '#B9BEC6' },
] as const;
export type ButtonCode = (typeof BUTTONS)[number]['code'];

/** Piping colours, for contrast piping (TCOL). */
export const TRIM_COLOURS = [
  { code: 'Z-01', hex: '#C9A24B' },
  { code: 'Z-02', hex: '#B9BEC6' },
  { code: 'K-51', hex: '#17181C' },
  { code: 'B-36', hex: '#27304F' },
  { code: 'R-61', hex: '#5A1F2B' },
  { code: 'W-01', hex: '#FAFAF7' },
] as const;
export type TrimColourCode = (typeof TRIM_COLOURS)[number]['code'];

/** Weaves (PAT). */
export const PATTERNS = ['plain', 'stripe', 'twill'] as const;
export type Pattern = (typeof PATTERNS)[number];

export type PresetRegion = 'sa' | 'gulf';

export interface Preset {
  code: string;
  region: PresetRegion;
  options: Partial<DesignOptions>;
  cloth?: Cloth;
  colour?: ColourCode;
}

/** Ready-made styles (PRESET): Saudi thobe styles, then other Gulf styles. */
export const PRESETS: readonly Preset[] = [
  { code: 'formal', region: 'sa', options: { collar: 'saudi', placket: 'open', ptip: 'point', cuff: 'kabak', pocket: 'point', fit: 'regular' } },
  { code: 'plain', region: 'sa', options: { collar: 'stand', placket: 'open', ptip: 'point', cuff: 'plain', pocket: 'point', fit: 'regular' } },
  { code: 'hidden', region: 'sa', options: { collar: 'saudi', placket: 'hidden', ptip: 'square', cuff: 'kabak', pocket: 'point', fit: 'slim' } },
  { code: 'zip', region: 'sa', options: { collar: 'stand', placket: 'zip', cuff: 'plain', pocket: 'point', fit: 'regular' } },
  {
    code: 'winter',
    region: 'sa',
    options: { collar: 'saudi', placket: 'hidden', ptip: 'point', cuff: 'kabak', pocket: 'point', fit: 'regular' },
    cloth: 'wl',
    colour: 'G-26',
  },
  { code: 'kuwaiti', region: 'gulf', options: { collar: 'kuwaiti', placket: 'hidden', cuff: 'plain', pocket: 'point', fit: 'loose' } },
  { code: 'qatari', region: 'gulf', options: { collar: 'qatari', placket: 'hidden', cuff: 'kabak', pocket: 'point', fit: 'regular' }, cloth: 'sat' },
  { code: 'emirati', region: 'gulf', options: { collar: 'emirati', placket: 'zip', cuff: 'wide', pocket: 'none', fit: 'loose' } },
  { code: 'omani', region: 'gulf', options: { collar: 'omani', placket: 'zip', cuff: 'wide', pocket: 'none', fit: 'loose' } },
];

/** Everything a design says about the piece. Stored as it is on the design (JSON). */
export interface DesignSpec {
  cloth: Cloth;
  /** A colour code of the card (W-02), or a colour the customer brought (#3F5B4A). */
  colour: string;
  pattern: Pattern;
  options: DesignOptions;
  button: ButtonCode;
  /** Used when the trim is contrast piping. */
  trimColour: TrimColourCode;
  /** Up to four embroidered letters; empty for none. */
  monogram: string;
}

// ---------------------------------------------------------------------------
// The shop's prices and choices

/**
 * Keys of the shop's catalog rows: "collar.qatari", "cloth.sw", "colour.W-02",
 * "button.BT-01", "trimColour.Z-01", "pattern.stripe", "preset.formal", "monogram".
 */
export const key = {
  option: (group: OptionGroup, option: string) => `${group}.${option}`,
  cloth: (cloth: string) => `cloth.${cloth}`,
  colour: (code: string) => `colour.${code}`,
  button: (code: string) => `button.${code}`,
  trimColour: (code: string) => `trimColour.${code}`,
  pattern: (pattern: string) => `pattern.${pattern}`,
  preset: (code: string) => `preset.${code}`,
  monogram: 'monogram',
} as const;

/** Every key a shop may set a price for: options, cloths, weaves and the monogram. */
export const PRICED_KEYS: readonly string[] = [
  ...CLOTHS.map(key.cloth),
  ...PATTERNS.map(key.pattern),
  ...OPTION_GROUPS.flatMap((g) => OPTIONS[g].map((o) => key.option(g, o))),
  key.monogram,
];

/** Every key a shop may switch off. */
export const SWITCHABLE_KEYS: readonly string[] = [
  ...PRICED_KEYS,
  ...COLOURS.map((c) => key.colour(c.code)),
  ...BUTTONS.map((b) => key.button(b.code)),
  ...TRIM_COLOURS.map((t) => key.trimColour(t.code)),
  ...PRESETS.map((p) => key.preset(p.code)),
];

export function isCatalogKey(value: string): boolean {
  return SWITCHABLE_KEYS.includes(value);
}

/** A shop's prices and offer, as the studio uses them. */
export interface ShopCatalog {
  /** The prices include VAT: the shop is registered for it (decision 350) */
  vat: boolean;
  /** Price of a thobe in halalas, with the VAT where there is one; null until the shop sets it. */
  thobe: number | null;
  /** Price of a boy's thobe; null means boys pay the thobe price. */
  kidThobe: number | null;
  /** Extra charge per key in halalas, like the thobe's price; a key not listed costs nothing extra. */
  prices: Readonly<Record<string, number>>;
  /** Keys of the choices the shop doesn't offer. */
  off: readonly string[];
}

export const EMPTY_CATALOG: ShopCatalog = { vat: false, thobe: null, kidThobe: null, prices: {}, off: [] };

/** A child's thobe is named and priced as a boy's thobe only where the shop has that price. */
export function asKidThobe(catalog: ShopCatalog, child: boolean): boolean {
  return child && catalog.kidThobe !== null;
}

export function offered(catalog: ShopCatalog, k: string): boolean {
  return !catalog.off.includes(k);
}

export function extraOf(catalog: ShopCatalog, k: string): number {
  return catalog.prices[k] ?? 0;
}

/** The lists of the catalog, each of which must keep at least one choice on offer. */
export const CATALOG_LISTS = ['cloth', 'colour', 'pattern', 'button', 'trimColour', ...OPTION_GROUPS] as const;
export type CatalogList = (typeof CATALOG_LISTS)[number];

export function keysOf(list: CatalogList): string[] {
  switch (list) {
    case 'cloth':
      return CLOTHS.map(key.cloth);
    case 'colour':
      return COLOURS.map((c) => key.colour(c.code));
    case 'pattern':
      return PATTERNS.map(key.pattern);
    case 'button':
      return BUTTONS.map((b) => key.button(b.code));
    case 'trimColour':
      return TRIM_COLOURS.map((t) => key.trimColour(t.code));
    default:
      return OPTIONS[list].map((o) => key.option(list, o));
  }
}

/** Lists in which the shop switched everything off: a design could not be made. */
export function emptyLists(off: readonly string[]): CatalogList[] {
  return CATALOG_LISTS.filter((list) => keysOf(list).every((k) => off.includes(k)));
}

/** A preset is shown when the shop offers it and every choice it sets. */
export function presetOffered(catalog: ShopCatalog, preset: Preset): boolean {
  if (!offered(catalog, key.preset(preset.code))) return false;
  const options = Object.entries(preset.options) as [OptionGroup, string][];
  if (!options.every(([g, o]) => offered(catalog, key.option(g, o)))) return false;
  if (preset.cloth && !offered(catalog, key.cloth(preset.cloth))) return false;
  if (preset.colour && !offered(catalog, key.colour(preset.colour))) return false;
  return true;
}

/** The design with a preset applied: its options, and its cloth and colour when it sets them. */
export function applyPreset(spec: DesignSpec, preset: Preset): DesignSpec {
  return {
    ...spec,
    options: { ...spec.options, ...preset.options },
    cloth: preset.cloth ?? spec.cloth,
    colour: preset.colour ?? spec.colour,
  };
}

/** The first preset the design still matches, if any: its name is the design's style. */
export function matchingPreset(spec: DesignSpec, presets: readonly Preset[] = PRESETS): Preset | null {
  return (
    presets.find(
      (p) =>
        (Object.entries(p.options) as [OptionGroup, string][]).every(([g, o]) => spec.options[g] === o) &&
        (!p.cloth || p.cloth === spec.cloth) &&
        (!p.colour || p.colour === spec.colour),
    ) ?? null
  );
}

function firstOffered<T extends string>(catalog: ShopCatalog, preferred: T, all: readonly T[], keyOf: (v: T) => string): T {
  if (offered(catalog, keyOf(preferred))) return preferred;
  return all.find((v) => offered(catalog, keyOf(v))) ?? preferred;
}

/** A new design (dzMake): Japanese blend, soft white W-02, white buttons, gold trim, the usual options. */
export function defaultSpec(catalog: ShopCatalog): DesignSpec {
  const options = Object.fromEntries(
    OPTION_GROUPS.map((g) => [g, firstOffered<string>(catalog, DEFAULT_OPTIONS[g], OPTIONS[g], (o) => key.option(g, o))]),
  ) as DesignOptions;
  return {
    cloth: firstOffered(catalog, 'jp', CLOTHS, key.cloth),
    colour: firstOffered<string>(
      catalog,
      'W-02',
      COLOURS.map((c) => c.code),
      key.colour,
    ),
    pattern: firstOffered(catalog, 'plain', PATTERNS, key.pattern),
    options,
    button: firstOffered<ButtonCode>(
      catalog,
      'BT-01',
      BUTTONS.map((b) => b.code),
      key.button,
    ),
    trimColour: firstOffered<TrimColourCode>(
      catalog,
      'Z-01',
      TRIM_COLOURS.map((t) => t.code),
      key.trimColour,
    ),
    monogram: '',
  };
}

// ---------------------------------------------------------------------------
// Colours and letters

const HEX = /^#[0-9A-F]{6}$/;

/** Whether the design's colour is one the customer brought rather than a card colour. */
export function isCustomColour(colour: string): boolean {
  return HEX.test(colour);
}

/** "#3f5b4a", "3F5B4A" or with Arabic digits → "#3F5B4A"; null if it isn't a colour. */
export function normalizeHex(typed: string): string | null {
  const m = /^#?([0-9a-f]{6})$/i.exec(toLatinDigits(typed.trim()));
  return m?.[1] ? `#${m[1].toUpperCase()}` : null;
}

/** The colour of a design, #RRGGBB. */
export function colourHex(colour: string): string {
  if (isCustomColour(colour)) return colour;
  return COLOURS.find((c) => c.code === colour)?.hex ?? '#F3F2EC';
}

export function buttonHex(code: string): string {
  return BUTTONS.find((b) => b.code === code)?.hex ?? BUTTONS[0].hex;
}

export function trimHex(code: string): string {
  return TRIM_COLOURS.find((t) => t.code === code)?.hex ?? TRIM_COLOURS[0].hex;
}

/** The thread matches the cloth: its code is the colour code, or MATCH for a brought colour. */
export function threadCode(colour: string): string {
  return `T-${isCustomColour(colour) ? 'MATCH' : colour}`;
}

/** Embroidered letters: at most this many. */
export const MONOGRAM_MAX = 4;

/**
 * Letters to embroider, Arabic or Latin, with digits, spaces and dots; Latin letters in
 * capitals. Empty means none; null means it can't be embroidered as typed.
 */
export function normalizeMonogram(typed: string): string | null {
  const text = toLatinDigits(typed).replace(/\s+/g, ' ').trim().toUpperCase();
  if (!text) return '';
  if (!/^[\p{L}\p{N} .]+$/u.test(text) || /\p{M}/u.test(text)) return null;
  return [...text].length <= MONOGRAM_MAX ? text : null;
}

// ---------------------------------------------------------------------------
// Reading a design

const isIn = <T extends string>(list: readonly T[], value: unknown): value is T => typeof value === 'string' && (list as readonly string[]).includes(value);

const COLOUR_CODES = COLOURS.map((c) => c.code);
const BUTTON_CODES = BUTTONS.map((b) => b.code);
const TRIM_CODES = TRIM_COLOURS.map((t) => t.code);

/** A stored design, checked against the codes; null when it isn't one. */
export function parseSpec(value: unknown): DesignSpec | null {
  if (!value || typeof value !== 'object') return null;
  const v = value as Record<string, unknown>;
  const o = (v.options ?? {}) as Record<string, unknown>;
  if (!OPTION_GROUPS.every((g) => isIn(OPTIONS[g], o[g]))) return null;
  const colour = typeof v.colour === 'string' && (isIn(COLOUR_CODES, v.colour) || isCustomColour(v.colour)) ? v.colour : null;
  const monogram = typeof v.monogram === 'string' ? normalizeMonogram(v.monogram) : null;
  if (!isIn(CLOTHS, v.cloth) || !colour || !isIn(PATTERNS, v.pattern) || !isIn(BUTTON_CODES, v.button) || !isIn(TRIM_CODES, v.trimColour) || monogram === null) {
    return null;
  }
  return {
    cloth: v.cloth,
    colour,
    pattern: v.pattern,
    options: Object.fromEntries(OPTION_GROUPS.map((g) => [g, o[g]])) as DesignOptions,
    button: v.button,
    trimColour: v.trimColour,
    monogram,
  };
}

/** The fields of the studio's form, one per choice. */
export const SPEC_FIELDS = ['cloth', 'colour', 'pattern', ...OPTION_GROUPS, 'button', 'trimColour', 'monogram'] as const;
export type SpecField = (typeof SPEC_FIELDS)[number];

/** unknown: not a code of the catalog (a tampered form); notOffered: the shop switched it off. */
export type SpecProblem = 'unknown' | 'notOffered' | 'colour' | 'monogram';

export type SpecCheck = { ok: true; spec: DesignSpec } | { ok: false; problems: Partial<Record<SpecField, SpecProblem>> };

/**
 * A design as submitted by the studio, checked on the server: every choice must be a code of
 * the catalog that the shop offers. A colour is a card code or a hex colour the customer brought.
 */
export function checkSpec(input: Partial<Record<SpecField, string>>, catalog: ShopCatalog): SpecCheck {
  const problems: Partial<Record<SpecField, SpecProblem>> = {};
  const pick = <T extends string>(field: SpecField, list: readonly T[], keyOf: (v: T) => string, mustOffer = true): T | null => {
    const value = input[field] ?? '';
    if (!isIn(list, value)) {
      problems[field] = 'unknown';
      return null;
    }
    if (mustOffer && !offered(catalog, keyOf(value))) {
      problems[field] = 'notOffered';
      return null;
    }
    return value;
  };

  const cloth = pick('cloth', CLOTHS, key.cloth);
  const pattern = pick('pattern', PATTERNS, key.pattern);
  const options: Partial<Record<OptionGroup, string>> = {};
  for (const g of OPTION_GROUPS) options[g] = pick<string>(g, OPTIONS[g], (o) => key.option(g, o)) ?? undefined;
  const button = pick('button', BUTTON_CODES, key.button);
  const trimColour = pick('trimColour', TRIM_CODES, key.trimColour, options.trim === 'contrast');

  let colour: string | null = null;
  const typedColour = (input.colour ?? '').trim();
  if (isIn(COLOUR_CODES, typedColour)) {
    if (offered(catalog, key.colour(typedColour))) colour = typedColour;
    else problems.colour = 'notOffered';
  } else {
    colour = normalizeHex(typedColour);
    if (!colour) problems.colour = 'colour';
  }

  const monogram = normalizeMonogram(input.monogram ?? '');
  if (monogram === null) problems.monogram = 'monogram';
  else if (monogram && !offered(catalog, key.monogram)) problems.monogram = 'notOffered';

  if (Object.keys(problems).length || !cloth || !pattern || !button || !trimColour || !colour || monogram === null) {
    return { ok: false, problems };
  }
  return { ok: true, spec: { cloth, colour, pattern, options: options as DesignOptions, button, trimColour, monogram } };
}

/** A design as the studio's form fields, e.g. to check a stored design against today's catalog. */
export function specFields(spec: DesignSpec): Record<SpecField, string> {
  return {
    cloth: spec.cloth,
    colour: spec.colour,
    pattern: spec.pattern,
    ...spec.options,
    button: spec.button,
    trimColour: spec.trimColour,
    monogram: spec.monogram,
  };
}

/** Whether two designs are the same piece. */
export function sameSpec(a: DesignSpec, b: DesignSpec): boolean {
  return (
    a.cloth === b.cloth &&
    a.colour === b.colour &&
    a.pattern === b.pattern &&
    a.button === b.button &&
    a.trimColour === b.trimColour &&
    a.monogram === b.monogram &&
    OPTION_GROUPS.every((g) => a.options[g] === b.options[g])
  );
}

/** The trim colour matters only with contrast piping. */
export function usesTrimColour(spec: Pick<DesignSpec, 'options'>): boolean {
  return spec.options.trim === 'contrast';
}

// ---------------------------------------------------------------------------
// Price (brief rule 4)

export type Garment = 'thobe' | 'kid_thobe';

export type PriceLine =
  | { kind: 'garment'; garment: Garment; amount: number }
  | { kind: 'cloth'; cloth: Cloth; amount: number }
  | { kind: 'option'; group: OptionGroup; option: string; amount: number }
  | { kind: 'pattern'; pattern: Pattern; amount: number }
  | { kind: 'monogram'; text: string; amount: number };

export interface DesignPrice {
  lines: PriceLine[];
  /** Halalas, VAT included */
  total: number;
}

/**
 * The price of a design (dzLines): the thobe (or the boy's thobe for a child), the cloth's
 * extra, each option's extra, the weave and the monogram. Lines that add nothing are left
 * out, except the garment. Null while the shop hasn't set the thobe price.
 */
export function designPrice(spec: DesignSpec, catalog: ShopCatalog, child: boolean): DesignPrice | null {
  if (catalog.thobe === null) return null;
  const kid = asKidThobe(catalog, child);
  const lines: PriceLine[] = [{ kind: 'garment', garment: kid ? 'kid_thobe' : 'thobe', amount: kid ? (catalog.kidThobe ?? 0) : catalog.thobe }];
  const cloth = extraOf(catalog, key.cloth(spec.cloth));
  if (cloth) lines.push({ kind: 'cloth', cloth: spec.cloth, amount: cloth });
  for (const g of OPTION_GROUPS) {
    const amount = extraOf(catalog, key.option(g, spec.options[g]));
    if (amount) lines.push({ kind: 'option', group: g, option: spec.options[g], amount });
  }
  const pattern = extraOf(catalog, key.pattern(spec.pattern));
  if (pattern) lines.push({ kind: 'pattern', pattern: spec.pattern, amount: pattern });
  if (spec.monogram) {
    const amount = extraOf(catalog, key.monogram);
    if (amount) lines.push({ kind: 'monogram', text: spec.monogram, amount });
  }
  return { lines, total: lines.reduce((sum, l) => sum + l.amount, 0) };
}

/** The most a price or an extra may be: 100,000 SAR, in halalas. */
export const PRICE_MAX = 10_000_000;

/**
 * A price typed in riyals, to halalas: "280", "15.5", "15,50", Arabic digits and decimal marks.
 * At most two decimals, no thousands separators; null when it isn't such an amount.
 */
export function parsePrice(typed: string): number | null {
  const text = toLatinDigits(typed).trim().replace(/[٫,،]/g, '.');
  if (!/^\d{1,6}(\.\d{1,2})?$/.test(text)) return null;
  const [whole = '0', fraction = ''] = text.split('.');
  return Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
}

/** Halalas as typed in a price field: 1550 → "15.5", 28000 → "280". */
export function priceInput(halalas: number): string {
  return String(halalas / 100);
}
