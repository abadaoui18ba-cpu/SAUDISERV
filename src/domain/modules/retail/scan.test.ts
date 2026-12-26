import { describe, expect, it } from 'vitest';
import { scanKey, type Key, type Scan } from './scan';

/** The keys one after the other, each so many milliseconds after the one before: what was read, or null. */
function typed(keys: readonly (string | Key)[], gap: number, last = gap): string[] | null {
  let scan: Scan | null = null, read: string[] | null = null, at = 1_000;
  for (const [i, k] of keys.entries()) {
    at += i === keys.length - 1 ? last : gap;
    ({ scan, read } = scanKey(scan, typeof k === 'string' ? { key: k, code: '', at } : { ...k, at }));
  }
  return read;
}

describe('a barcode read by a scanner', () => {
  it('is what came faster than a hand, ended by Enter or by Tab', () => {
    expect(typed([...'6281000000058', 'Enter'], 5)).toEqual(['6281000000058']);
    expect(typed([...'6281000000058', 'Tab'], 30)).toEqual(['6281000000058']);
    // One that takes its time over Enter.
    expect(typed([...'6281', 'Enter'], 50, 110)).toEqual(['6281']);
  });

  it('isn’t what somebody types, nor two or three keys that came together', () => {
    expect(typed([...'6281000000058', 'Enter'], 90)).toBeNull();
    expect(typed([...'6281000000058', 'Enter'], 5, 400)).toBeNull();
    expect(typed([...'000', 'Enter'], 5)).toBeNull();
    // Moved in between, it is no barcode.
    expect(typed([...'6281', 'ArrowLeft', 'Enter'], 5)).toBeNull();
    expect(typed([...'6281', { key: 'F5', code: 'F5', at: 0 }, 'Enter'], 5)).toBeNull();
    expect(scanKey(null, { key: 'Enter', code: 'Enter', at: 0 })).toEqual({ scan: null, read: null });
  });

  it('starts after what was typed before it', () => {
    let scan: Scan | null = null;
    for (const [key, at] of [['1', 0], ['2', 300], ['6', 1_000], ['2', 1_005], ['8', 1_010], ['1', 1_015]] as const) scan = scanKey(scan, { key, code: '', at }).scan;
    expect(scanKey(scan, { key: 'Enter', code: 'Enter', at: 1_020 }).read).toEqual(['6281']);
  });

  it('is read in letters too while the computer writes Arabic', () => {
    const keys: Key[] = [['ِ', 'KeyA'], ['Shift', 'ShiftLeft'], ['لآ', 'KeyB'], ['-', 'Minus'], ['5', 'Digit5'], ['ز', 'Period'], ['ظ', 'Slash'], ['8', 'Digit8'], ['Enter', 'Enter']].map(([key, code]) => ({ key: key!, code: code!, at: 0 }));
    expect(typed(keys, 8)).toEqual(['ِلآ-5زظ8', 'AB-5./8']);
  });
});
