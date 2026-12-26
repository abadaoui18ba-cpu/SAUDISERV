import { existsSync, globSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/**
 * A section's pages send the browser only the words that its own parts there need, so that they stay light
 * (`messages` in each section's layout). A part that asks for others would show their keys in place of the
 * words: "retail.branch" where it should say "Branch". Types don't see it, for those words do exist.
 */
const SECTIONS = { retail: 'products', stock: 'stock', buy: 'purchasing', team: 'people', books: 'accounts', reach: 'marketing' };

/** What a layout sends: "forms", "retail.fields"… */
function sentBy(section: string): string[] {
  const object = /messages=\{\{(.*?)\}\}>/s.exec(readFileSync(`src/app/(shop)/${section}/layout.tsx`, 'utf8'))?.[1] ?? '';
  const parts = [...object.matchAll(/(\w+): \{([^}]*)\}/g)].flatMap(([, name, inner]) => [...(inner ?? '').matchAll(/(\w+):/g)].map(([, key]) => `${name}.${key}`));
  return [...parts, ...(object.replace(/\w+: \{[^}]*\}/g, '').match(/\w+/g) ?? [])];
}

/** What a file asks for: a namespace, and in it the keys it writes out, as far as they are written ("reasons." of `reasons.${why}`). */
function askedIn(code: string): { all: string; keys: string[] }[] {
  return [...code.matchAll(/const (\w+) = useTranslations\('([\w.]+)'\)/g)].map(([, name, all]) => {
    const calls = [...code.matchAll(new RegExp(`\\b${name}(?:\\.rich)?\\(([^,)]*)`, 'g'))].map(([, arg]) => arg ?? '');
    return { all: all ?? '', keys: calls.flatMap((arg) => [...arg.matchAll(/(?:^|[?:]\s*)['`]([\w.]+)/g)].map(([, key]) => `${all}.${key}`)) };
  });
}

describe('the words that go to the browser', () => {
  it('are all that its parts ask for, in every section', () => {
    expect(sentBy('products')).toEqual(['retail.fields', 'errors', 'forms']);
    const missing = Object.entries(SECTIONS).flatMap(([module, section]) => {
      expect(existsSync(`src/app/(shop)/${section}/layout.tsx`), section).toBe(true);
      const sent = sentBy(section), there = (path: string) => sent.some((s) => path === s || path.startsWith(`${s}.`));
      return globSync(`src/components/modules/${module}/*.tsx`).flatMap((file) => {
        const code = readFileSync(file, 'utf8');
        if (!code.startsWith("'use client'")) return [];
        return askedIn(code).flatMap(({ all, keys }) => (there(all) ? [] : keys.filter((k) => !there(k)).map((k) => `${file}: ${k}`)));
      });
    });
    expect(missing).toEqual([]);
  });
});
