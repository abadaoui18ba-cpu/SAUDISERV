import { describe, expect, it } from 'vitest';
import { checkOrderSettings, DEFAULT_SETTINGS, readSettings } from './settings';

const typed = { depositPercent: '50', rushPercent: '30', rushDaysPercent: '50', queuePercent: '50', workDays: ['6', '0', '1', '2', '3', '4'] };

describe('shop settings', () => {
  it('has the brief’s defaults: 50% deposit, rush ×1.3 in half the days, Saturday to Thursday', () => {
    expect(readSettings({})).toEqual(DEFAULT_SETTINGS);
    expect(readSettings(null)).toEqual(DEFAULT_SETTINGS);
    expect(DEFAULT_SETTINGS.orders).toEqual({ depositPercent: 50, rushPercent: 30, rushDaysPercent: 50, queuePercent: 50, workDays: [6, 0, 1, 2, 3, 4] });
  });

  it('keeps each stored value that is valid and replaces only the others', () => {
    const settings = readSettings({ orders: { depositPercent: 30, rushPercent: -5, rushDaysPercent: '40', workDays: [4, 6, 9, 6] } });
    expect(settings.orders).toEqual({ depositPercent: 30, rushPercent: 30, rushDaysPercent: 50, queuePercent: 50, workDays: [6, 4] });
  });

  it('falls back to the default week when no day is stored', () => {
    expect(readSettings({ orders: { workDays: [] } }).orders.workDays).toEqual([6, 0, 1, 2, 3, 4]);
  });
});

describe('the orders card of Setup', () => {
  it('reads percentages typed in Arabic or Latin digits, with or without %', () => {
    const check = checkOrderSettings({ ...typed, depositPercent: '٣٠٪', rushPercent: '25%', workDays: ['0', '6', '5'] });
    expect(check).toEqual({ ok: true, orders: { depositPercent: 30, rushPercent: 25, rushDaysPercent: 50, queuePercent: 50, workDays: [6, 0, 5] } });
  });

  it('refuses values out of range and a week without working days', () => {
    const check = checkOrderSettings({ ...typed, depositPercent: '120', rushDaysPercent: '5', queuePercent: 'half', workDays: [] });
    expect(check).toEqual({ ok: false, problems: { depositPercent: 'percent', rushDaysPercent: 'percent', queuePercent: 'percent', workDays: 'workDays' } });
  });

  it('accepts no deposit and no rush charge', () => {
    expect(checkOrderSettings({ ...typed, depositPercent: '0', rushPercent: '0' })).toMatchObject({ ok: true, orders: { depositPercent: 0, rushPercent: 0 } });
  });
});
