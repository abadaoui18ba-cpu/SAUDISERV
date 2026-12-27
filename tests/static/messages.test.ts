/** Every screen, message and error exists in Arabic and English (brief section 3). */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { parse, TYPE, type MessageFormatElement } from '@formatjs/icu-messageformat-parser';
import { describe, expect, it } from 'vitest';
import { TRIAL_DAYS } from '@/domain/subscription';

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

/** The arguments a message takes, with their kind: "count:plural", "name", "<b>"... */
function argumentsOf(elements: MessageFormatElement[], found = new Set<string>()): Set<string> {
  for (const el of elements) {
    switch (el.type) {
      case TYPE.argument:
        found.add(el.value);
        break;
      case TYPE.number:
      case TYPE.date:
      case TYPE.time:
        found.add(`${el.value}:${TYPE[el.type]}`);
        break;
      case TYPE.plural:
      case TYPE.select:
        found.add(`${el.value}:${TYPE[el.type]}`);
        for (const option of Object.values(el.options)) argumentsOf(option.value, found);
        break;
      case TYPE.tag:
        found.add(`<${el.value}>`);
        argumentsOf(el.children, found);
        break;
      default:
        break;
    }
  }
  return found;
}

const argumentsIn = (text: string) => [...argumentsOf(parse(text, { requiresOtherClause: true }))].sort();

describe('messages', () => {
  it('have the same keys in Arabic and English', () => {
    expect(Object.keys(ar).sort()).toEqual(Object.keys(en).sort());
  });

  it('are never empty', () => {
    for (const [key, text] of [...Object.entries(ar), ...Object.entries(en)]) expect(text.trim(), key).not.toBe('');
  });

  it('are valid ICU messages with the same arguments in both languages', () => {
    for (const key of Object.keys(ar)) expect(argumentsIn(ar[key] ?? ''), key).toEqual(argumentsIn(en[key] ?? ''));
  });

  it('promise on the landing page as many free days as a shop gets', () => {
    // Its sentences write the number; every other page gets it from the shop's own dates.
    const inWords = { 3: 'الثلاثة', 5: 'الخمسة', 7: 'السبعة', 10: 'العشرة' }[TRIAL_DAYS as number];
    for (const key of ['hero.promises.trial', 'faq.items.start.a', 'faq.items.after.q', 'start.title', 'start.lede', 'start.steps.shop', 'cta', 'knowledge.cta.button']) {
      const full = key.startsWith('knowledge.') ? key : `landing.${key}`;
      expect(en[full], key).toMatch(new RegExp(`\\b${TRIAL_DAYS}[- ](free )?days?\\b`));
      expect(ar[full], key).toMatch(new RegExp(`(^|[ >])${TRIAL_DAYS} أيام( |$)|(الأيام|أيامك) ${inWords} `));
    }
  });

  it('write the Arabic file in Arabic', () => {
    // Brand names, codes and the language switch are the only Latin-only entries. A format made
    // of placeholders and signs only ("{quantity} × {name}") has no language.
    const words = (text: string) => text.replace(/\{[^{}]*\}/g, '');
    const latinOnly = Object.entries(ar).filter(([, text]) => !/[\u0600-\u06FF]/.test(text) && /[A-Za-z]/.test(words(text)));
    expect(latinOnly.map(([k]) => k).sort()).toEqual(['brand.latin', 'shell.otherLanguage']);
  });

  it('write the English file without Arabic, except the language switch', () => {
    const withArabic = Object.entries(en).filter(([, text]) => /[\u0600-\u06FF]/.test(text));
    expect(withArabic.map(([k]) => k)).toEqual(['shell.otherLanguage']);
  });
});
