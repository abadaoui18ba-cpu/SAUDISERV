import { describe, expect, it } from 'vitest';
import { LOCALES } from '@/i18n/config';
import { pageOf } from '@/domain/tracking';
import { ARTICLES } from '.';

/** Every article exists in Arabic and English (brief section 3), with an address that stays as written. */
describe('knowledge articles', () => {
  it('have different addresses, recorded under their own names', () => {
    expect(new Set(ARTICLES.map((a) => a.slug)).size).toBe(ARTICLES.length);
    for (const a of ARTICLES) expect(pageOf(`/knowledge/${a.slug}`)).toBe(`/knowledge/${a.slug}`);
  });

  it.each(ARTICLES.map((a) => [a.slug, a] as const))('%s says the same things in both languages', (_slug, a) => {
    const shape = (locale: 'ar' | 'en') => a[locale].blocks.map((b) => ('ul' in b ? `ul${b.ul.length}` : 'ol' in b ? `ol${b.ol.length}` : Object.keys(b)[0]));
    expect(shape('ar')).toEqual(shape('en'));
    for (const locale of LOCALES) expect(a[locale].description.length).toBeLessThanOrEqual(165);
    expect(a.ar.title).toMatch(/[\u0600-\u06FF]/);
    expect(a.en.title).not.toMatch(/[\u0600-\u06FF]/);
    expect(a.updated >= a.published).toBe(true);
  });
});
