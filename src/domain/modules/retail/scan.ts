/**
 * A barcode scanner is a keyboard that types a barcode faster than a hand can, and presses Enter (decision 501). Nothing
 * else tells it from somebody typing, so the keys are timed: what comes that fast is a barcode, wherever the cursor is.
 */

/** Keys closer to each other than this are a scanner's, in milliseconds: a very quick hand takes longer. */
const GAP = 60;
/** The key that ends it may take a little longer. */
const END = 120;
/** Fewer than this isn't a barcode: two or three keys may come together by chance. */
const LEAST = 4;

export interface Key {
  /** What it types, in the language the keyboard is in */
  key: string;
  /** Which key it is, whatever the language: "KeyA" */
  code: string;
  /** When, in milliseconds */
  at: number;
}

/** What came so far, one key close behind the other. */
export interface Scan {
  typed: string;
  /** The same as an English keyboard types it: letters come out in Arabic while the computer writes Arabic */
  plain: string;
  at: number;
}

const PLAIN: Record<string, string> = { Period: '.', Slash: '/' };
/** It types something. In Arabic one key types two letters at once: "لا". */
const types = ({ key, code }: Key): boolean => key.length === 1 || (key.length === 2 && /^Key[A-Z]$/.test(code));
const plainOf = ({ key, code }: Key): string => (/^[ -~]$/.test(key) ? key : (/^Key([A-Z])$/.exec(code)?.[1] ?? PLAIN[code] ?? key));

/** One key more. `read`: this one ended a barcode, which it gives as it was typed and as an English keyboard types it. */
export function scanKey(before: Scan | null, k: Key): { scan: Scan | null; read: string[] | null } {
  if (k.key === 'Shift' || k.key === 'CapsLock') return { scan: before, read: null };
  if (k.key === 'Enter' || k.key === 'Tab') {
    const read = before && before.typed.length >= LEAST && k.at - before.at <= END ? [...new Set([before.typed, before.plain])] : null;
    return { scan: null, read };
  }
  if (!types(k)) return { scan: null, read: null };
  const so = before && k.at - before.at <= GAP ? before : null;
  return { scan: { typed: (so?.typed ?? '') + k.key, plain: (so?.plain ?? '') + plainOf(k), at: k.at }, read: null };
}
