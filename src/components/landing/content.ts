/**
 * What the landing page shows and lets a visitor try: the workshop tag's choices (the catalog's
 * own codes), the show of eight designs, the sample names of the search, the demo shop's screens.
 * Pure, for the server sections and the client parts alike.
 */
import { lookOf, type ThobeLook } from '@/components/thobe/spec';
import { DEFAULT_OPTIONS, type ButtonCode, type ColourCode, type DesignOptions } from '@/domain/catalog';
import type { ModuleName } from '@/domain/modules';
import type { Stage } from '@/domain/order';
import { STAGE_ROLE } from '@/domain/production';
import type { Role } from '@/domain/roles';
import { searchKey } from '@/domain/search';
import type { Locale } from '@/i18n/config';

/** The groups on the workshop tag: the four a customer talks about first. */
export const TAG_GROUPS = ['collar', 'placket', 'cuff', 'pocket'] as const;
export type TagGroup = (typeof TAG_GROUPS)[number];

/** Each group's choices on the tag, in the design's order. */
export const TAG_OPTIONS = {
  collar: ['saudi', 'stand', 'kuwaiti', 'qatari', 'emirati', 'omani'],
  placket: ['hidden', 'open', 'zip'],
  cuff: ['kabak', 'plain', 'button'],
  pocket: ['point', 'square', 'none'],
} as const satisfies { [G in TagGroup]: readonly DesignOptions[G][] };

export type TagOption<G extends TagGroup> = (typeof TAG_OPTIONS)[G][number];

/** Cloth colours and buttons on the tag (codes of the colour card). */
export const TAG_COLOURS = ['W-01', 'C-11', 'C-14', 'G-21', 'B-31', 'G-26', 'B-36', 'N-43', 'K-51'] as const satisfies readonly ColourCode[];
export const TAG_BUTTONS = ['BT-01', 'BT-07', 'BT-05'] as const satisfies readonly ButtonCode[];

export type TagDesign = { [G in TagGroup]: TagOption<G> } & { colour: (typeof TAG_COLOURS)[number]; button: (typeof TAG_BUTTONS)[number] };

/** The sample order number on the tag and in the sample messages (the product's A-number). */
export const SAMPLE_ORDER = 'A-1049';

/** The show: eight designs the hero turns through until the visitor takes over. The first is where the tag starts. */
export const SHOW: readonly TagDesign[] = [
  { colour: 'C-11', collar: 'saudi', cuff: 'kabak', placket: 'hidden', pocket: 'point', button: 'BT-01' },
  { colour: 'B-36', collar: 'qatari', cuff: 'kabak', placket: 'hidden', pocket: 'point', button: 'BT-07' },
  { colour: 'W-01', collar: 'kuwaiti', cuff: 'plain', placket: 'open', pocket: 'square', button: 'BT-01' },
  { colour: 'G-26', collar: 'emirati', cuff: 'plain', placket: 'hidden', pocket: 'none', button: 'BT-05' },
  { colour: 'N-43', collar: 'stand', cuff: 'button', placket: 'zip', pocket: 'point', button: 'BT-07' },
  { colour: 'G-21', collar: 'omani', cuff: 'kabak', placket: 'hidden', pocket: 'point', button: 'BT-01' },
  { colour: 'K-51', collar: 'saudi', cuff: 'kabak', placket: 'open', pocket: 'point', button: 'BT-07' },
  { colour: 'B-31', collar: 'kuwaiti', cuff: 'button', placket: 'hidden', pocket: 'square', button: 'BT-01' },
];

export const FIRST_DESIGN: TagDesign = SHOW[0] as TagDesign;

/** The Emirati and Omani collars have no placket: their tassel takes its place (as the figure draws them). */
export const hasTassel = (design: Pick<TagDesign, 'collar'>) => design.collar === 'emirati' || design.collar === 'omani';

/** How the tag's design looks, with the studio's defaults for everything the tag doesn't ask. */
export function tagLook(design: TagDesign, view: ThobeLook['view'] = 'front'): ThobeLook {
  const options: DesignOptions = { ...DEFAULT_OPTIONS, collar: design.collar, placket: design.placket, cuff: design.cuff, pocket: design.pocket };
  return lookOf({ cloth: 'jp', colour: design.colour, pattern: 'plain', options, button: design.button, trimColour: 'Z-01', monogram: '' }, view);
}

/** Who has the piece at each stage: the front desk takes and hands over, the workshop's roles do the work; at Ready a message goes out by itself. */
export const STAGE_OWNER: Record<Stage, Role | 'message'> = { new: 'reception', ...STAGE_ROLE, ready: 'message', done: 'reception' };

/** The demo shop's screens on the landing page, in the tabs' order. */
export const SCREENS = ['dashboard', 'orders', 'studio', 'customers', 'board', 'station'] as const;
export type Screen = (typeof SCREENS)[number];

/** Captures of the demo shop (scripts/landing-shots.ts): the counter's screens and the owner's phone. */
export const SHOT = { width: 1700, height: 950 } as const;
export const PHONE_SHOT = { width: 520, height: 1040 } as const;
export const shotPath = (screen: Screen | 'phone', locale: Locale) => `/landing/shots/${screen}-${locale}.webp`;

/** The parts every shop has, in the order a piece goes through them. */
export const CORE_PARTS = ['customers', 'studio', 'orders', 'workshop', 'pickup', 'messages', 'dashboard'] as const;

/** Khayt's sections on the landing page, in the order an owner meets them; e-invoicing only where this Khayt is set up for it. */
export const LANDING_SECTIONS = ['stock', 'buy', 'retail', 'team', 'books', 'reach', 'einv'] as const satisfies readonly ModuleName[];

/**
 * Each section's captures of the demo shop (scripts/landing-shots.ts), as the pages they show.
 * E-invoicing's are taken with the section switched on and no showroom connected.
 */
export const SECTION_PAGES = {
  stock: ['/stock', '/stock?tab=cut', '/stock?tab=pace'],
  buy: ['/purchasing', '/purchasing?tab=need', '/purchasing?tab=suppliers'],
  retail: ['/products', '/products/sell', '/products?tab=earned'],
  team: ['/people', '/people?tab=pay', '/people?tab=line'],
  books: ['/accounts', '/accounts?tab=boxes', '/accounts?tab=vat'],
  reach: ['/marketing', '/marketing?tab=offers', '/marketing?tab=groups'],
  einv: ['/e-invoicing', '/settings/sections'],
} as const satisfies Record<ModuleName, readonly string[]>;

/** How many things the page says of each section. */
export const SECTION_POINTS = [1, 2, 3, 4, 5] as const;

export const sectionShotPath = (section: ModuleName, view: number, locale: Locale) => `/landing/sections/${section}-${view}-${locale}.webp`;

/** The thobes on the rail: designs of the show, each with a sample order number near the tag's. */
export const RAIL: readonly { design: TagDesign; order: string }[] = [6, 2, 4, 0, 5, 1].map((i, n) => ({ design: SHOW[i] as TagDesign, order: `A-${1041 + n * 3}` }));

/** Sample names for the search: invented, as different counters would type them. Arabic in both languages. */
export const SEARCH_NAMES = ['أحمد العتيبي', 'إبراهيم الأحمدي', 'آدم الحربي', 'أسامة الغامدي', 'يحيى الشهري', 'حمزة القحطاني', 'عبدالله الدوسري'] as const;
export const SEARCH_FIRST = 'احمد';

/** Letters the customer search counts as one (searchKey in src/domain/search.ts). */
export const LETTER_GROUPS = ['أ إ آ ا', 'ة ه', 'ى ي'] as const;

/** A run of a name's characters, [start, end), counted with Array.from. */
export type Range = readonly [number, number];

const isSpace = (c: string) => /\s/.test(c);

/**
 * Where the typed words are in a name, matched as the customer search matches them: each word
 * must appear, however the hamza, taa marbuta, alef maqsura and diacritics were typed. The runs
 * are merged and in order; null when a word is missing or nothing is typed.
 */
export function matchName(name: string, typed: string): Range[] | null {
  const words = searchKey(typed).split(' ').filter(Boolean);
  if (!words.length) return null;
  const chars = Array.from(name);
  // The name folded one character at a time, remembering which character each folded one came from.
  let folded = '';
  const from: number[] = [];
  chars.forEach((c, i) => {
    for (const f of isSpace(c) ? ' ' : searchKey(c)) {
      folded += f;
      from.push(i);
    }
  });
  const runs: [number, number][] = [];
  for (const word of words) {
    const at = folded.indexOf(word);
    if (at < 0) return null;
    let end = (from[at + word.length - 1] ?? 0) + 1;
    // A diacritic or tatweel after the last letter stays with it.
    while (end < chars.length && !isSpace(chars[end] ?? '') && searchKey(chars[end] ?? '') === '') end++;
    runs.push([from[at] ?? 0, end]);
  }
  runs.sort((a, b) => a[0] - b[0]);
  const merged: [number, number][] = [];
  for (const run of runs) {
    const last = merged.at(-1);
    if (last && run[0] <= last[1]) last[1] = Math.max(last[1], run[1]);
    else merged.push([run[0], run[1]]);
  }
  return merged;
}

/** A name cut into plain and matched pieces, for marking the matches. */
export function namePieces(name: string, runs: readonly Range[] | null): { text: string; hit: boolean }[] {
  const chars = Array.from(name);
  if (!runs?.length) return [{ text: name, hit: false }];
  const pieces: { text: string; hit: boolean }[] = [];
  let at = 0;
  for (const [start, end] of runs) {
    if (start > at) pieces.push({ text: chars.slice(at, start).join(''), hit: false });
    pieces.push({ text: chars.slice(start, end).join(''), hit: true });
    at = end;
  }
  if (at < chars.length) pieces.push({ text: chars.slice(at).join(''), hit: false });
  return pieces;
}
