import { describe, expect, it } from 'vitest';
import { hasWebAddress, normalizeCrNumber, normalizeVatNumber, vatStatus } from './shop';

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

describe('what a shop said about VAT (decision 350)', () => {
  it('is that it is registered, by its number; that it isn’t; or nothing yet', () => {
    expect(vatStatus({ vatNumber: '300000000000003', noVat: false })).toBe('registered');
    expect(vatStatus({ vatNumber: null, noVat: true })).toBe('notRegistered');
    expect(vatStatus({ vatNumber: null, noVat: false })).toBe('unsaid');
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

describe('a web address in a name', () => {
  it('is found as a link, www, or a dotted domain in Latin or Arabic letters', () => {
    for (const name of ['https://x.co', 'Visit www.noor', 'noor.com', 'خياط النور example.sa', 'محل.السعودية', 'NOOR.COM', 'shop.example.co', 'Dr.Khalid win.example.com'])
      expect(hasWebAddress(name), name).toBe(true);
  });

  it('leaves ordinary names alone, with an abbreviation or initials', () => {
    for (const name of ['خياط النور', 'Al Noor Tailoring Co.', 'A.B Tailors', 'Noor & Sons', 'خياط 2000', 'St. Thobe']) expect(hasWebAddress(name), name).toBe(false);
  });

  it('leaves titles alone, typed without a space after their dot', () => {
    for (const name of ['د.محمد العتيبي', 'م.خالد', 'أ.سعود', 'Dr.Khalid', 'Eng.Omar Ali', 'خياط د.سالم']) expect(hasWebAddress(name), name).toBe(false);
  });
});
