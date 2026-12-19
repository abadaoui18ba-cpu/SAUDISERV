import { describe, expect, it } from 'vitest';
import { formatSaudiMobile, normalizeSaudiMobile, toLatinDigits } from './phone';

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

  it('turns Arabic digits into Latin digits', () => {
    expect(toLatinDigits('رقم ١٢٣ و۴۵۶')).toBe('رقم 123 و456');
  });
});
