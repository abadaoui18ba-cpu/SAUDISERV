import { describe, expect, it } from 'vitest';
import { formatSaudiMobile, formatSaudiPhone, normalizeMobile, normalizeSaudiMobile, normalizeSaudiPhone, toLatinDigits, whatsappUrl } from './phone';

describe('Saudi mobile numbers (rule 1)', () => {
  it.each([
    ['0551234821', '+966551234821'],
    ['+966551234821', '+966551234821'],
    ['055 123 4821', '+966551234821'],
    ['055-123-4821', '+966551234821'],
    ['551234821', '+966551234821'],
    ['966551234821', '+966551234821'],
    ['00966551234821', '+966551234821'],
    ['+966 0551234821', '+966551234821'],
    ['٠٥٥١٢٣٤٨٢١', '+966551234821'],
    ['۰۵۵۱۲۳۴۸۲۱', '+966551234821'],
    ['  0501234567 ', '+966501234567'],
    // Copied from WhatsApp or a contact card, with marks nobody sees around it or inside it
    ['\u202A+966 55 123 4821\u202C', '+966551234821'],
    ['\u2066+966 55 123 4821\u2069', '+966551234821'],
    ['\u200E055\u200B1234821\uFEFF', '+966551234821'],
    ['\u061C٠٥٥\u00A0١٢٣ ٤٨٢١', '+966551234821'],
  ])('accepts %s', (input, e164) => {
    expect(normalizeSaudiMobile(input)).toBe(e164);
  });

  it.each([
    [''],
    ['05512348'], // too short
    ['055123482199'], // too long
    ['0112345678'], // a landline
    ['+971551234821'], // another country
    ['05512a4821'],
    ['phone'],
  ])('refuses %s', (input) => {
    expect(normalizeSaudiMobile(input)).toBeNull();
  });

  it('shows a stored number the way people write it', () => {
    expect(formatSaudiMobile('+966551234821')).toBe('055 123 4821');
    expect(formatSaudiMobile('+12025550123')).toBe('+12025550123');
  });

  it('turns Arabic digits into Latin digits, and leaves out what nobody sees', () => {
    expect(toLatinDigits('رقم ١٢٣ و۴۵۶')).toBe('رقم 123 و456');
    expect(toLatinDigits('\u2067١٢٫٥\u2069')).toBe('12٫5');
  });

  it('takes a mobile number of another country with its code, for a supplier abroad', () => {
    expect(normalizeMobile('055 123 4821')).toBe('+966551234821');
    expect(normalizeMobile('+971 50 123 4567')).toBe('+971501234567');
    expect(normalizeMobile('00971-50-123-4567')).toBe('+971501234567');
    // Without its country's code nobody knows whose it is; and a Saudi number has to be a mobile.
    expect(normalizeMobile('050 123 456')).toBeNull();
    expect(normalizeMobile('+966 11 234 5678')).toBeNull();
    expect(normalizeMobile('971501234567')).toBeNull();
  });

  it('opens WhatsApp on a Saudi mobile number', () => {
    expect(whatsappUrl('+966551234567')).toBe('https://wa.me/966551234567');
    expect(whatsappUrl('055 123 4567')).toBe('https://wa.me/966551234567');
    expect(whatsappUrl('011 234 5678')).toBeNull();
  });
});

describe('Saudi shop phones', () => {
  it.each([
    ['011 234 5678', '+966112345678', '011 234 5678'],
    ['+966 12 234 5678', '+966122345678', '012 234 5678'],
    ['920012345', '+966920012345', '9200 12345'],
    ['800 123 4567', '+9668001234567', '800 123 4567'],
    ['0551234821', '+966551234821', '055 123 4821'],
  ])('accepts %s', (input, e164, shown) => {
    expect(normalizeSaudiPhone(input)).toBe(e164);
    expect(formatSaudiPhone(e164)).toBe(shown);
  });

  it.each([['1234'], ['0812345678'], ['92001234'], ['+97142345678']])('refuses %s', (input) => {
    expect(normalizeSaudiPhone(input)).toBeNull();
  });
});
