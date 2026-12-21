/**
 * The realistic thobe figure: what to draw, and where, for a design and a set of
 * measurements. Ported from the prototype (prototype/photo.js): one photo of the thobe and
 * small aligned parts (collar, placket, pocket, cuffs), composed and recoloured on a canvas.
 * Everything here is pure; compose.ts does the drawing.
 */
import {
  buttonHex,
  CLOTH_GLOSS,
  colourHex,
  DEFAULT_OPTIONS as CATALOG_DEFAULT_OPTIONS,
  trimHex,
  type Cloth,
  type DesignOptions,
  type DesignSpec,
  type Pattern,
} from '@/domain/catalog';
import type { Measure, Measurements } from '@/domain/measurements';

/** Size of every image in public/thobe, in pixels. */
export const IMAGE = { width: 768, height: 1152 } as const;

/** The option codes are the catalog's (src/domain/catalog.ts). */
export type ThobeOptions = DesignOptions;
export type Collar = DesignOptions['collar'];
export type Fit = DesignOptions['fit'];
/** Cloth codes of the prototype (CLOTH in studio.js); the thobe uses the catalog's first five. */
export type FigureCloth = Cloth | 'cr' | 'bw';

/** How the thobe looks: the design's choices and colours. */
export interface ThobeLook {
  view: 'front' | 'back';
  /** Cloth colour, #RRGGBB */
  hex: string;
  options: ThobeOptions;
  /** Up to four embroidered letters */
  monogram: string;
  buttonHex: string;
  trimHex: string;
  pattern: Pattern;
  cloth: FigureCloth;
  /** Shine of the cloth, 0 to 1 */
  gloss: number;
}

/** TH0 in studio.js. */
export const DEFAULT_OPTIONS: ThobeOptions = CATALOG_DEFAULT_OPTIONS;

/**
 * The figure of the measurement card (figD in pro.js): a soft white thobe in Japanese blend
 * (W-02), white buttons (BT-01), gold trim colour (Z-01), the standard options.
 */
export const MEASUREMENT_LOOK: ThobeLook = {
  view: 'front',
  hex: '#F3F2EC',
  options: DEFAULT_OPTIONS,
  monogram: '',
  buttonHex: '#F5F5F0',
  trimHex: '#C9A24B',
  pattern: 'plain',
  cloth: 'jp',
  gloss: 0.1,
};

/** How a design looks from the front or the back (thobePhoto in photo.js). */
export function lookOf(spec: DesignSpec, view: ThobeLook['view'] = 'front'): ThobeLook {
  return {
    view,
    hex: colourHex(spec.colour),
    options: spec.options,
    monogram: spec.monogram,
    buttonHex: buttonHex(spec.button),
    trimHex: trimHex(spec.trimColour),
    pattern: spec.pattern,
    cloth: spec.cloth,
    gloss: CLOTH_GLOSS[spec.cloth],
  };
}

/** Where each part sits on the base photo, in image pixels (TPH.pos). */
export const PART_POSITION = {
  c_stand: [291, 0],
  c_kuwaiti: [291, 0],
  c_qatari: [291, 0],
  c_emirati: [153, 0],
  c_omani: [153, 0],
  p_open_pt: [353, 172],
  p_open_sq: [353, 172],
  p_zip: [353, 172],
  p_hidden_sq: [353, 172],
  k_square: [407, 213],
  k_none: [407, 213],
  f_plain: [92, 483],
  f_button: [92, 483],
  bk_stand: [276, 0],
  bk_none: [276, 0],
  bk_plain: [76, 472],
  bk_button: [76, 472],
} as const satisfies Record<string, readonly [number, number]>;

export type Part = keyof typeof PART_POSITION;

const hasTassel = (o: ThobeOptions) => o.collar === 'emirati' || o.collar === 'omani';

/** Parts laid over the front photo, in drawing order (tphLayers). */
export function frontParts(o: ThobeOptions): Part[] {
  const parts: Part[] = [];
  const tassel = hasTassel(o);
  // The Emirati and Omani wide-sleeve photos have their own collar.
  const ownCollar = tassel && o.cuff === 'wide';
  if (!tassel) {
    const placket: Part | null =
      o.placket === 'zip' ? 'p_zip' : o.placket === 'open' ? (o.ptip === 'square' ? 'p_open_sq' : 'p_open_pt') : o.ptip === 'square' ? 'p_hidden_sq' : null;
    if (placket) parts.push(placket);
  }
  if (o.pocket === 'square') parts.push('k_square');
  else if (o.pocket === 'none') parts.push('k_none');
  if (o.cuff === 'plain') parts.push('f_plain');
  else if (o.cuff === 'button') parts.push('f_button');
  if (o.collar !== 'saudi' && !ownCollar) parts.push(`c_${o.collar}`);
  return parts;
}

/** Parts laid over the back photo (tphBackLayers); wide sleeves have their own photo. */
export function backParts(o: ThobeOptions): Part[] {
  const parts: Part[] = [];
  if (o.cuff === 'plain') parts.push('bk_plain');
  else if (o.cuff === 'button') parts.push('bk_button');
  if (o.collar === 'stand') parts.push('bk_stand');
  else if (hasTassel(o)) parts.push('bk_none');
  return parts;
}

/** The photo a view starts from. */
export function basePhoto(look: Pick<ThobeLook, 'view' | 'options'>): string {
  const o = look.options;
  if (look.view === 'back') return o.cuff === 'wide' ? 'back_wide' : 'back';
  if (o.cuff !== 'wide') return 'base';
  return hasTassel(o) ? `wide_${o.collar}` : 'base_wide';
}

/** The parts of a view, each drawn over its mask. */
export function partsOf(look: Pick<ThobeLook, 'view' | 'options'>): Part[] {
  return look.view === 'back' ? backParts(look.options) : frontParts(look.options);
}

/** Every image file a look needs (names in public/thobe, without .webp). */
export function imagesOf(look: Pick<ThobeLook, 'view' | 'options'>): string[] {
  return [basePhoto(look), ...partsOf(look).flatMap((p) => [p, `${p}_m`])];
}

/** A button: centre x, centre y, radius, in image pixels. */
export type Button = readonly [number, number, number];

/** Button centres per part (TPH_BTN). */
const BUTTONS: Record<string, readonly Button[]> = {
  saudi: [
    [381, 123, 4.6],
    [381, 134.5, 4.6],
  ],
  kuwaiti: [
    [379.5, 122.5, 4.6],
    [379.5, 134.5, 4.6],
  ],
  stand: [[380, 117, 5.2]],
  open_pt: [
    [378.7, 169, 4.6],
    [378.7, 228, 4.6],
    [378.7, 287, 4.6],
    [378.7, 352.5, 4.6],
  ],
  open_sq: [
    [378, 164, 4.6],
    [378, 238.5, 4.6],
    [378, 313.5, 4.6],
    [378, 389, 4.6],
  ],
  button: [
    [169.5, 564, 4.6],
    [586, 564, 4.6],
  ],
  kabak: [
    [169.5, 565, 5.6],
    [589.5, 565, 5.6],
  ],
};

/** Buttons on the front: collar, open placket, cuffs. */
export function frontButtons(o: ThobeOptions): Button[] {
  return [
    ...(BUTTONS[o.collar] ?? []),
    ...(!hasTassel(o) && o.placket === 'open' ? (BUTTONS[o.ptip === 'square' ? 'open_sq' : 'open_pt'] ?? []) : []),
    ...(BUTTONS[o.cuff] ?? []),
  ];
}

/** Buttons on the back: cufflink (kabak) or buttoned cuffs. */
export function backButtons(o: ThobeOptions): Button[] {
  if (o.cuff === 'kabak') {
    return [
      [169, 568.5, 5.6],
      [587, 568.5, 5.6],
    ];
  }
  if (o.cuff === 'button') {
    return [
      [187.5, 568, 4.6],
      [567, 568, 4.6],
    ];
  }
  return [];
}

/** Perceived lightness of a colour, 0 (black) to 1 (white) (tphLum). */
export function luminance(hex: string): number {
  const n = Number.parseInt(hex.slice(1), 16);
  return (((n >> 16) & 255) * 0.3 + ((n >> 8) & 255) * 0.59 + (n & 255) * 0.11) / 255;
}

const FIT_SCALE: Record<Fit, number> = { slim: 0.95, regular: 1, loose: 1.06 };
const clamp = (min: number, max: number, x: number) => Math.max(min, Math.min(max, x));

/** The prototype's reference body, in millimetres: the figure as photographed. */
const REFERENCE_BODY = { length: 1480, chest: 1120, shoulder: 470, sleeve: 620 } as const;

/**
 * How the figure follows the person: wider for a larger chest and shoulder, shorter for a
 * shorter thobe, longer or shorter sleeves (tphDraw and tphSleeve), against the reference body
 * (length 148, chest 112, shoulder 47, sleeve 62 cm). Each measure known shapes its part, so
 * the figure follows a sheet while it is being filled; one not known yet keeps the reference.
 */
export function bodyShape(m: Partial<Measurements> | null, o: ThobeOptions): { width: number; height: number; sleeve: number } {
  const fit = FIT_SCALE[o.fit];
  const breadth = (['chest', 'shoulder'] as const).flatMap((k) => {
    const value = m?.[k];
    return value === undefined ? [] : [value / REFERENCE_BODY[k]];
  });
  const length = m?.length ?? REFERENCE_BODY.length;
  const sleeve = m?.sleeve;
  return {
    width: breadth.length ? fit * clamp(0.6, 1.12, breadth.reduce((a, b) => a + b) / breadth.length) : fit,
    height: clamp(0.6, 1.04, length / REFERENCE_BODY.length),
    sleeve: o.cuff === 'wide' || sleeve === undefined ? 1 : clamp(0.85, 1.15, sleeve / length / (REFERENCE_BODY.sleeve / REFERENCE_BODY.length)),
  };
}

/** The floor line, where the hem stands, as a fraction of the image height. */
export const FLOOR_Y = 0.958;

/** A dimension line: from (x1, y1) to (x2, y2), label at (labelX, labelY); fractions of the image. */
export interface Dimension {
  measure: Measure;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  labelX: number;
  labelY: number;
}

/** TPH_DIM, by measure. */
const DIMENSIONS: Dimension[] = [
  { measure: 'neck', x1: 0.44, y1: 0.062, x2: 0.56, y2: 0.062, labelX: 0.66, labelY: 0.05 },
  { measure: 'shoulder', x1: 0.3, y1: 0.128, x2: 0.7, y2: 0.128, labelX: 0.5, labelY: 0.128 },
  { measure: 'chest', x1: 0.335, y1: 0.235, x2: 0.665, y2: 0.235, labelX: 0.42, labelY: 0.235 },
  { measure: 'waist', x1: 0.34, y1: 0.355, x2: 0.66, y2: 0.355, labelX: 0.5, labelY: 0.355 },
  { measure: 'hip', x1: 0.315, y1: 0.47, x2: 0.685, y2: 0.47, labelX: 0.5, labelY: 0.47 },
  { measure: 'hem', x1: 0.265, y1: 0.925, x2: 0.735, y2: 0.925, labelX: 0.5, labelY: 0.925 },
  { measure: 'length', x1: 0.14, y1: 0.07, x2: 0.14, y2: 0.955, labelX: 0.14, labelY: 0.62 },
  { measure: 'sleeve', x1: 0.735, y1: 0.135, x2: 0.8, y2: 0.5, labelX: 0.82, labelY: 0.31 },
  { measure: 'cuff', x1: 0.715, y1: 0.515, x2: 0.8, y2: 0.515, labelX: 0.83, labelY: 0.545 },
];

/** Dimension lines for a sleeve ratio: the sleeve line and the cuff follow the stretched sleeve. */
export function dimensions(sleeve: number): Dimension[] {
  const sy = (y: number) => 0.13 + (y - 0.13) * sleeve;
  return DIMENSIONS.map((d) =>
    d.measure === 'sleeve' ? { ...d, y2: sy(d.y2) } : d.measure === 'cuff' ? { ...d, y1: sy(d.y1), y2: sy(d.y2), labelY: sy(d.labelY) } : d,
  );
}
