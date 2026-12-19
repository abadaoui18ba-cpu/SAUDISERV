/** Every screen, message and error exists in Arabic and English (brief section 3). */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

type Tree = { [key: string]: string | Tree };
const load = (locale: string): Tree =>
  JSON.parse(readFileSync(path.resolve(import.meta.dirname, `../../messages/${locale}.json`), 'utf8')) as Tree;

function flatten(tree: Tree, prefix = ''): Record<string, string> {
  return Object.entries(tree).reduce<Record<string, string>>((acc, [k, v]) => {
    const key = prefix ? `${prefix}.${k}` : k;
    return typeof v === 'string' ? { ...acc, [key]: v } : { ...acc, ...flatten(v, key) };
  }, {});
}

const ar = flatten(load('ar'));
const en = flatten(load('en'));
const placeholders = (s: string) => [...s.matchAll(/\{(\w+)/g)].map((m) => m[1]).sort();

describe('messages', () => {
  it('have the same keys in Arabic and English', () => {
    expect(Object.keys(ar).sort()).toEqual(Object.keys(en).sort());
  });

  it('are never empty', () => {
    for (const [key, text] of [...Object.entries(ar), ...Object.entries(en)]) expect(text.trim(), key).not.toBe('');
  });

  it('use the same placeholders in both languages', () => {
    for (const key of Object.keys(ar)) expect(placeholders(ar[key] ?? ''), key).toEqual(placeholders(en[key] ?? ''));
  });

  it('write the Arabic file in Arabic', () => {
    // Brand names, codes and the language switch are the only Latin-only entries.
    const latinOnly = Object.entries(ar).filter(([, text]) => !/[\u0600-\u06FF]/.test(text));
    expect(latinOnly.map(([k]) => k).sort()).toEqual(['brand.latin', 'shell.otherLanguage']);
  });
});
