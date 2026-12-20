import { describe, expect, it } from 'vitest';
import { addressFrom } from './request';

describe('the caller’s network address', () => {
  it('is the entry the proxies added, never one the caller wrote before them', () => {
    expect(addressFrom('203.0.113.7', 1)).toBe('203.0.113.7');
    expect(addressFrom('10.9.9.9, 203.0.113.7', 1)).toBe('203.0.113.7');
    expect(addressFrom('10.9.9.9, 203.0.113.7, 172.16.0.2', 2)).toBe('203.0.113.7');
    expect(addressFrom(' 10.9.9.9 ,, 203.0.113.7 ', 1)).toBe('203.0.113.7');
  });

  it('takes the first entry when there are fewer than the proxies, and none without the header', () => {
    expect(addressFrom('203.0.113.7', 2)).toBe('203.0.113.7');
    expect(addressFrom(null, 1)).toBeNull();
    expect(addressFrom(' , ', 1)).toBeNull();
  });
});
