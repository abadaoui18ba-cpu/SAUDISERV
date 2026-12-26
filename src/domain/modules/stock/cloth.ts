/**
 * The cloths of a shop's list, and what an order is made from (decision 408).
 */
import type { DesignSpec } from '../../catalog';

/** The studio's cloth that one of the shop's is: its kind, colour and weave. */
export type StudioCloth = Pick<DesignSpec, 'cloth' | 'colour' | 'pattern'>;

/** What an order is made from: a cloth of the list, the customer's own, or none of the list. */
export const CLOTH_SOURCES = ['cloth', 'own', 'none'] as const;
export type ClothSource = (typeof CLOTH_SOURCES)[number];

/** Why a roll, or a part of it, is written off (decision 406). A roll typed by mistake isn't waste. */
export const OFF_REASONS = ['offcut', 'damaged', 'returned', 'mistake'] as const;
export type OffReason = (typeof OFF_REASONS)[number];

export function isOffReason(value: unknown): value is OffReason {
  return typeof value === 'string' && (OFF_REASONS as readonly string[]).includes(value);
}

/** Cloth that was thrown away, not given back or never there. */
export function isWaste(reason: string | null): boolean {
  return reason === 'offcut' || reason === 'damaged';
}

/** What a movement is (stock_moves.kind), as the log names it. */
export const MOVE_KINDS = ['in', 'cut', 'back', 'count', 'off'] as const;
export type MoveKind = (typeof MOVE_KINDS)[number];

export const CLOTH_NAME_MAX = 80;
export const CLOTH_TEXT_MAX = 60;
/** Rolls taken in at once. */
export const ROLLS_AT_ONCE = 20;
/** Labels printed at once: a delivery of a purchase order may bring more. */
export const LABELS_AT_ONCE = 60;

/** The cloths a design asks for: the ones the shop says are the studio's cloth it is drawn with. */
export function matchesOf<T extends { studio: StudioCloth | null }>(spec: StudioCloth | null, cloths: readonly T[]): T[] {
  return spec ? cloths.filter((c) => c.studio?.cloth === spec.cloth && c.studio.colour === spec.colour && c.studio.pattern === spec.pattern) : [];
}

/** What an order's cloth is, from what someone said, else from its design. "ask": someone has to say. */
export type ItemSource = { kind: 'cloth'; clothId: string; said: boolean } | { kind: 'own' } | { kind: 'none' } | { kind: 'ask'; matches: string[] };

export function sourceOf(row: { source: string | null; clothId: string | null } | null, matches: readonly { id: string }[]): ItemSource {
  if (row?.source === 'own' || row?.source === 'none') return { kind: row.source };
  if (row?.clothId) return { kind: 'cloth', clothId: row.clothId, said: true };
  const [only] = matches;
  return only && matches.length === 1 ? { kind: 'cloth', clothId: only.id, said: false } : { kind: 'ask', matches: matches.map((m) => m.id) };
}
