import { describe, expect, it } from 'vitest';
import { LOCALES } from '@/i18n/config';
import { pageOf } from '@/domain/tracking';
import { ARTICLES } from '.';
import { llmsFull, llmsIndex } from './llms';

/** Every article exists in Arabic and English (brief section 3), with an address that stays as written. */
describe('knowledge articles', () => {
  it('have different addresses, recorded under their own names', () => {
    expect(new Set(ARTICLES.map((a) => a.slug)).size).toBe(ARTICLES.length);
    for (const a of ARTICLES) expect(pageOf(`/knowledge/${a.slug}`)).toBe(`/knowledge/${a.slug}`);
  });

  it('are all listed, in both languages, for AI tools', () => {
    for (const a of ARTICLES) {
      for (const address of [`https://k.test/knowledge/${a.slug}`, `https://k.test/en/knowledge/${a.slug}`]) expect(llmsIndex('https://k.test')).toContain(address);
      expect(llmsFull('https://k.test')).toContain(a.ar.summary);
      expect(llmsFull('https://k.test')).toContain(a.en.summary);
    }
  });

  it.each(ARTICLES.map((a) => [a.slug, a] as const))('%s says the same things in both languages', (_slug, a) => {
    const shape = (locale: 'ar' | 'en') => a[locale].blocks.map((b) => ('ul' in b ? `ul${b.ul.length}` : 'ol' in b ? `ol${b.ol.length}` : 'table' in b ? `table${b.table.head.length}x${b.table.rows.length}` : Object.keys(b)[0]));
    expect(shape('ar')).toEqual(shape('en'));
    for (const locale of LOCALES) expect(a[locale].description.length).toBeLessThanOrEqual(165);
    expect(a.ar.title).toMatch(/[\u0600-\u06FF]/);
    expect(a.en.title).not.toMatch(/[\u0600-\u06FF]/);
    expect(a.updated >= a.published).toBe(true);
    expect(a.ar.faq.length).toBe(a.en.faq.length);
    for (const locale of LOCALES) {
      expect(a[locale].summary).not.toBe('');
      for (const block of a[locale].blocks) if ('table' in block) for (const row of block.table.rows) expect(row.length).toBe(block.table.head.length);
    }
  });
});
