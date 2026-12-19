import { describe, expect, it } from 'vitest';
import { birthYearRange, contactRules, isChannel, isRelation, maskedMobile, mobileTail } from './customer';

describe('customers', () => {
  it('lets a customer without a phone collect with the printed receipt only (rule 1)', () => {
    expect(contactRules({ mobile: null, channel: 'whatsapp', marketingConsent: true })).toEqual({ channel: 'receipt', marketingConsent: false });
    expect(contactRules({ mobile: '+966551234821', channel: 'sms', marketingConsent: true })).toEqual({ channel: 'sms', marketingConsent: true });
  });

  it('shows only the last four digits of a number in lists', () => {
    expect(mobileTail('+966551234821')).toBe('4821');
    expect(mobileTail(null)).toBeNull();
    expect(maskedMobile('4821')).toBe('+966 5• ••• 4821');
  });

  it('accepts birth years from a hundred years ago to this year', () => {
    expect(birthYearRange(2026)).toEqual({ min: 1926, max: 2026 });
  });

  it('knows its channels and relations', () => {
    expect(isChannel('whatsapp')).toBe(true);
    expect(isChannel('email')).toBe(false);
    expect(isRelation('son')).toBe(true);
    expect(isRelation('cousin')).toBe(false);
  });
});
