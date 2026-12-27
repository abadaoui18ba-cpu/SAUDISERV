import { describe, expect, it } from 'vitest';
import { localeOfPath, localPath } from './urls';

describe('addresses that say their language', () => {
  it('gives each language its own', () => {
    expect([localPath('/', 'ar'), localPath('/', 'en')]).toEqual(['/', '/en']);
    expect(localPath('/knowledge', 'en')).toBe('/en/knowledge');
  });

  it('reads the language back', () => {
    expect(localeOfPath('/en')).toEqual({ locale: 'en', path: '/' });
    expect(localeOfPath('/en/knowledge/a-b')).toEqual({ locale: 'en', path: '/knowledge/a-b' });
    expect(localeOfPath('/knowledge')).toEqual({ locale: 'ar', path: '/knowledge' });
    for (const path of ['/', '/sign-up', '/en/orders', '/english', '/knowledgeable']) expect(localeOfPath(path)).toBeNull();
  });
});
