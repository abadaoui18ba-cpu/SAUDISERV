/**
 * What a cut takes from which roll, as the screens send it back (decision 411): the cutter's "Done"
 * carries what their card showed, so that what they saw is what is recorded.
 */
import { QUANTITY_MAX } from '../../order';
import { ROLL_MAX_CM } from '../../amounts';

/** So much from a roll, by the shop's number for it. */
export interface FromRoll {
  number: number;
  cm: number;
}

/** The most rolls that one order is cut from: at worst each of its pieces is from a roll of its own. */
export const ROLLS_A_CUT = QUANTITY_MAX;

/** "12:640,14:320": the roll, and the centimetres. */
export function writeSaid(from: readonly FromRoll[]): string {
  return from.map((f) => `${f.number}:${f.cm}`).join(',');
}

/** Null when it isn't what writeSaid() writes. */
export function readSaid(text: string): FromRoll[] | null {
  const parts = text.split(',').map((part) => /^([1-9]\d{0,8}):([1-9]\d{0,5})$/.exec(part));
  const from = parts.flatMap((p) => (p ? [{ number: Number(p[1]), cm: Number(p[2]) }] : []));
  return from.length === parts.length && from.length <= ROLLS_A_CUT && from.every((f) => f.cm <= ROLL_MAX_CM) ? joined(from) : null;
}

/** A roll named twice counts once, with both lengths. */
export function joined(from: readonly FromRoll[]): FromRoll[] {
  const sums = new Map<number, number>();
  for (const f of from) sums.set(f.number, (sums.get(f.number) ?? 0) + f.cm);
  return [...sums].map(([number, cm]) => ({ number, cm }));
}
