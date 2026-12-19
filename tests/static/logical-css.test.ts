/**
 * Arabic is the default layout (right to left), so the UI uses logical CSS only:
 * start/end, never left/right (CLAUDE.md, brief section 3).
 * A line that must use a physical side (rare: drawing on a canvas) ends with
 * `logical-css-ok: <reason>`.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = path.resolve(import.meta.dirname, '../..');
const SCAN = ['src'];
const SKIP_DIRS = new Set(['generated', 'node_modules']);

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) return SKIP_DIRS.has(name) ? [] : files(full);
    return /\.(tsx?|css)$/.test(name) ? [full] : [];
  });
}

/** Physical Tailwind utilities, with or without variants (hover:, md:, rtl: ...) and negative values. */
const TAILWIND = [
  /(?<![\w-])-?(ml|mr|pl|pr|left|right|scroll-ml|scroll-mr|scroll-pl|scroll-pr|border-l|border-r|rounded-l|rounded-r|rounded-tl|rounded-tr|rounded-bl|rounded-br)-[\w[\].%/-]+/,
  /(?<![\w-])(text-left|text-right|float-left|float-right|clear-left|clear-right|border-l|border-r|rounded-l|rounded-r|rounded-tl|rounded-tr|rounded-bl|rounded-br|origin-left|origin-right|bg-left|bg-right|object-left|object-right)(?![\w-])/,
];

/** Physical properties in CSS files and in React style objects. */
const CSS = [
  /(^|[\s;{])(margin|padding|border)-(left|right)(-[a-z]+)?\s*:/,
  /(^|[\s;{])(left|right)\s*:/,
  /text-align\s*:\s*(left|right)/,
  /(float|clear)\s*:\s*(left|right)/,
  /border-(top|bottom)-(left|right)-radius/,
];
const STYLE_OBJECT = [/\b(marginLeft|marginRight|paddingLeft|paddingRight|borderLeft\w*|borderRight\w*)\s*:/, /[{,]\s*(left|right)\s*:/];

function offences(file: string): string[] {
  const rel = path.relative(ROOT, file);
  const isCss = file.endsWith('.css');
  const rules = isCss ? CSS : [...TAILWIND, ...STYLE_OBJECT];
  return readFileSync(file, 'utf8')
    .split('\n')
    .flatMap((line, i) => {
      if (line.includes('logical-css-ok:')) return [];
      // Comments in CSS may mention the words; only declarations count.
      const code = isCss ? line.replace(/\/\*.*?\*\//g, '') : line;
      const hit = rules.map((r) => code.match(r)).find(Boolean);
      return hit ? [`${rel}:${i + 1}: ${hit[0].trim()}`] : [];
    });
}

describe('logical CSS only', () => {
  it('uses start/end instead of left/right everywhere in src', () => {
    const all = SCAN.flatMap((d) => files(path.join(ROOT, d))).flatMap(offences);
    expect(all).toEqual([]);
  });

  it('catches physical utilities and properties (self-check)', () => {
    const tw = (s: string) => TAILWIND.some((r) => r.test(s));
    expect(tw('className="ml-2"')).toBe(true);
    expect(tw('className="hover:pr-4"')).toBe(true);
    expect(tw('className="-left-3"')).toBe(true);
    expect(tw('className="text-right"')).toBe(true);
    expect(tw('className="ms-2 pe-4 start-0 text-start rounded-s-lg border-e"')).toBe(false);
    expect(tw('className="inset-x-0 mx-auto"')).toBe(false);
    const css = (s: string) => CSS.some((r) => r.test(s));
    expect(css('  margin-left: 4px;')).toBe(true);
    expect(css('.a { left: 0 }')).toBe(true);
    expect(css('  inset-inline-start: 0;')).toBe(false);
    expect(css('  padding-inline-end: 8px;')).toBe(false);
  });
});
