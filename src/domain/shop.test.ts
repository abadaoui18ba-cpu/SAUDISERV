import { describe, expect, it } from 'vitest';
import { normalizeCrNumber, normalizeVatNumber } from './shop';

describe('commercial registration number', () => {
  it('takes 10 digits, Arabic digits and spaces included', () => {
    expect(normalizeCrNumber('1010 123456')).toBe('1010123456');
    expect(normalizeCrNumber('١٠١٠١٢٣٤٥٦')).toBe('1010123456');
  });

  it('refuses anything else', () => {
    expect(normalizeCrNumber('101012345')).toBeNull();
    expect(normalizeCrNumber('10101234567')).toBeNull();
    expect(normalizeCrNumber('CR1010123456')).toBeNull();
  });
});

describe('VAT registration number', () => {
  it('takes 15 digits that start and end with 3', () => {
    expect(normalizeVatNumber('300000000000003')).toBe('300000000000003');
    expect(normalizeVatNumber('3000 0000 0000 003')).toBe('300000000000003');
  });

  it('refuses a number that does not start and end with 3, or has the wrong length', () => {
    expect(normalizeVatNumber('100000000000003')).toBeNull();
    expect(normalizeVatNumber('300000000000001')).toBeNull();
    expect(normalizeVatNumber('30000000000003')).toBeNull();
  });
});
