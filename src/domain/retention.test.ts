import { describe, expect, it } from 'vitest';
import { MESSAGE_STATUSES } from './messages';
import { FINISHED_MESSAGE_STATUSES, monthsBefore, RETENTION, retentionCutoffs } from './retention';

const at = (iso: string) => new Date(iso);

describe('retention periods', () => {
  it('goes back whole calendar months, keeping the time of day', () => {
    expect(monthsBefore(at('2026-12-20T00:17:05.123Z'), 12).toISOString()).toBe('2025-12-20T00:17:05.123Z');
    expect(monthsBefore(at('2026-01-15T10:00:00Z'), 1).toISOString()).toBe('2025-12-15T10:00:00.000Z');
    expect(monthsBefore(at('2026-03-15T10:00:00Z'), 0).toISOString()).toBe('2026-03-15T10:00:00.000Z');
  });

  it('turns a day the earlier month lacks into its last day', () => {
    expect(monthsBefore(at('2026-03-31T08:00:00Z'), 1).toISOString()).toBe('2026-02-28T08:00:00.000Z');
    expect(monthsBefore(at('2028-03-31T08:00:00Z'), 1).toISOString()).toBe('2028-02-29T08:00:00.000Z');
    // 29 February less five years
    expect(monthsBefore(at('2028-02-29T21:00:00Z'), 60).toISOString()).toBe('2023-02-28T21:00:00.000Z');
  });

  it('deletes customers after five quiet years and messages after a year', () => {
    expect(RETENTION).toEqual({ customerYears: 5, messageMonths: 12, accessLogYears: 2 });
    const cut = retentionCutoffs(at('2026-12-20T00:17:00Z'));
    expect(cut.customers.toISOString()).toBe('2021-12-20T00:17:00.000Z');
    expect(cut.messages.toISOString()).toBe('2025-12-20T00:17:00.000Z');
  });

  it('never deletes a message that may still go', () => {
    expect(FINISHED_MESSAGE_STATUSES).not.toContain('queued');
    expect(FINISHED_MESSAGE_STATUSES).not.toContain('sending');
    expect([...FINISHED_MESSAGE_STATUSES, 'queued', 'sending'].sort()).toEqual([...MESSAGE_STATUSES].sort());
  });
});
