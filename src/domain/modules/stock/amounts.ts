/**
 * Lengths and quantities of the stock (decisions 405 and 414): cloth in whole centimetres, supplies in
 * thousandths of their unit, so that nothing is ever rounded away. Typed as a shop writes them: Arabic
 * or Latin digits, with a point or a comma before the decimals.
 */
import { toLatinDigits } from '../../phone';

/** How a roll's length may be typed. Everything is shown in metres. */
export const LENGTH_UNITS = ['m', 'yd'] as const;
export type LengthUnit = (typeof LENGTH_UNITS)[number];

export function isLengthUnit(value: unknown): value is LengthUnit {
  return value === 'm' || value === 'yd';
}

/** Centimetres in a yard. */
const YARD_CM = 91.44;

/** The longest a roll may be, and the most a piece may take. */
export const ROLL_MAX_CM = 30_000;
export const PIECE_MAX_CM = 2_000;
/** The most of a supply: a million of its unit. */
export const QUANTITY_MAX = 1_000_000_000;

/** A number typed with at most `places` decimals, counted in the last of them: ("22.5", 2) → 2250. Null when it isn't one. */
function scaled(typed: string, places: number): number | null {
  const text = toLatinDigits(typed).trim();
  // A comma before three digits may mean thousands ("2,400"): it is asked again rather than guessed.
  const found = /^(\d{1,7})(?:[.٫](\d+)|[,،](\d{1,2}))?$/.exec(text);
  if (!found) return null;
  const decimals = found[2] ?? found[3] ?? '';
  if (decimals.length > places) return null;
  return Number(found[1]) * 10 ** places + Number(decimals.padEnd(places, '0') || 0);
}

/** A length typed in metres, to centimetres: "22.5" → 2250, "٣٫٢٥" → 325. */
export function parseMetres(typed: string): number | null {
  return scaled(typed, 2);
}

/** A length typed in metres or in yards, to centimetres: 25 yards → 2286. */
export function parseLength(typed: string, unit: LengthUnit): number | null {
  const hundredths = scaled(typed, 2);
  if (hundredths === null || unit === 'm') return hundredths;
  return Math.round((hundredths * YARD_CM) / 100);
}

/** Centimetres as typed in a field of metres: 2250 → "22.5". */
export function metresInput(cm: number): string {
  return String(cm / 100);
}

/** What a supply is counted in: pieces, metres, or spools of thread. */
export const SUPPLY_UNITS = ['piece', 'metre', 'spool'] as const;
export type SupplyUnit = (typeof SUPPLY_UNITS)[number];

export function isSupplyUnit(value: unknown): value is SupplyUnit {
  return typeof value === 'string' && (SUPPLY_UNITS as readonly string[]).includes(value);
}

/** A quantity of a supply, to thousandths of its unit: "0.15" → 150. Pieces are whole: "2.5" buttons is null. */
export function parseQuantity(typed: string, unit: SupplyUnit): number | null {
  const thousandths = scaled(typed, 3);
  return thousandths === null || (unit === 'piece' && thousandths % 1000 !== 0) ? null : thousandths;
}

/** Thousandths as typed in a field: 150 → "0.15". */
export function quantityInput(thousandths: number): string {
  return String(thousandths / 1000);
}
