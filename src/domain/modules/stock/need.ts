/**
 * How much cloth a piece takes (decision 407): one figure a garment, and less for shorter ones where the
 * shop wants it. All typed by the shop: Khayt has no figure of its own.
 */
import { PIECE_MAX_CM } from '../../amounts';

/** Up to this length of the thobe, a piece takes so much. */
export interface NeedStep {
  upToMm: number;
  cm: number;
}

export interface Need {
  /** What a piece takes, whatever its length, unless a step below fits it */
  cm: number;
  /** The shortest first */
  steps: NeedStep[];
}

export const NEED_STEPS_MAX = 3;

/** What one piece takes: the first step its length fits in, else the garment's own figure. Null while the shop typed none. */
export function pieceCm(need: Need | null | undefined, lengthMm: number | null): number | null {
  if (!need) return null;
  return (lengthMm === null ? undefined : need.steps.find((s) => lengthMm <= s.upToMm))?.cm ?? need.cm;
}

/** The least a garment can take: the size of the smallest remnant that is still good for it. */
export function smallestCm(need: Need): number {
  return Math.min(need.cm, ...need.steps.map((s) => s.cm));
}

/**
 * The steps put in order, or null when they contradict each other: two for the same length, or one that
 * takes as much as a longer thobe does.
 */
export function orderedSteps(cm: number, steps: readonly NeedStep[]): NeedStep[] | null {
  const sorted = [...steps].sort((a, b) => a.upToMm - b.upToMm);
  const ok = sorted.every((s, i) => s.upToMm > (sorted[i - 1]?.upToMm ?? 0) && s.cm > (sorted[i - 1]?.cm ?? 0) && s.cm < cm);
  return ok ? sorted : null;
}

const isCount = (v: unknown, max: number): v is number => typeof v === 'number' && Number.isInteger(v) && v > 0 && v <= max;

/** The steps as stored, checked: anything else in the column counts as none. */
export function parseSteps(value: unknown): NeedStep[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((s: unknown) => {
    const step = s as Partial<NeedStep> | null;
    return step && isCount(step.upToMm, 5_000) && isCount(step.cm, PIECE_MAX_CM) ? [{ upToMm: step.upToMm, cm: step.cm }] : [];
  });
}
