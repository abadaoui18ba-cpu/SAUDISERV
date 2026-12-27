import { describe, expect, it } from 'vitest';
import { ACTIVITY_GROUPS, GROUP_SUBJECTS, groupOf, groupPrefixes, isActivityGroup } from './activity';

describe('activity groups', () => {
  it('puts an action in the group of its first word', () => {
    expect(groupOf('payment.refunded')).toBe('money');
    expect(groupOf('cash.closed')).toBe('money');
    expect(groupOf('design.approved')).toBe('designs');
    expect(groupOf('measurement.created')).toBe('customers');
    expect(groupOf('staff.pin_locked')).toBe('team');
    expect(groupOf('message_template.on')).toBe('shop');
    expect(groupOf('shop.logo.changed')).toBe('shop');
    expect(groupOf('nothing.known')).toBeNull();
    expect(groupOf('')).toBeNull();
  });

  it('filters a group by the beginnings of its actions, and All by none', () => {
    expect(groupPrefixes('all')).toEqual([]);
    expect(groupPrefixes('money')).toEqual(['payment.', 'invoice.', 'cash.', 'einv.', 'buy.', 'books.']);
    // "price." never catches "prices.": the dot is part of the beginning.
    expect(groupPrefixes('prices')).toEqual(['price.']);
  });

  it('gives each word one group', () => {
    const words = Object.values(GROUP_SUBJECTS).flat();
    expect(new Set(words).size).toBe(words.length);
    expect(ACTIVITY_GROUPS.filter((g) => g !== 'all')).toEqual(Object.keys(GROUP_SUBJECTS));
  });

  it('knows its groups', () => {
    expect(isActivityGroup('team')).toBe(true);
    expect(isActivityGroup('Team')).toBe(false);
    expect(isActivityGroup(undefined)).toBe(false);
  });
});
