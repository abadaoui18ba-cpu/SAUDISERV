import { describe, expect, it } from 'vitest';
import { GB, HEALTH, isWatched, partsDown, type Signs } from './health';

const NOW = new Date('2026-12-22T12:00:00Z');
const ago = (minutes: number) => new Date(NOW.getTime() - minutes * 60_000);
const HOURS = 60;

const well = (over: Partial<Signs> = {}, beats: Signs['beats'] = {}): Signs => ({
  storage: true,
  disk: { free: 30 * GB, total: 100 * GB },
  emails: true,
  beats: { counting: ago(90 * 24 * HOURS), worker: ago(1), backup: ago(8 * HOURS), ...beats },
  ...over,
});

describe('the parts nobody sees', () => {
  it('are fine while each shows itself in time', () => {
    expect(partsDown(well(), NOW)).toEqual([]);
    expect(partsDown(well({}, { worker: ago(10), backup: ago(36 * HOURS) }), NOW)).toEqual([]);
  });

  it('are named when one stops', () => {
    expect(partsDown(well({ storage: false }), NOW)).toEqual(['storage']);
    expect(partsDown(well({}, { worker: ago(11) }), NOW)).toEqual(['worker']);
    expect(partsDown(well({}, { backup: ago(36 * HOURS + 1) }), NOW)).toEqual(['backup']);
    expect(partsDown(well({ disk: { free: HEALTH.diskFreeGb * GB, total: 50 * GB } }), NOW)).toEqual([]);
    expect(partsDown(well({ disk: { free: HEALTH.diskFreeGb * GB - 1, total: 50 * GB } }), NOW)).toEqual(['disk']);
    expect(partsDown(well({ storage: false, disk: { free: 0, total: GB } }, { worker: undefined, backup: undefined }), NOW)).toEqual(['storage', 'worker', 'disk', 'backup']);
  });

  it('are counted from when the signs are kept, on a server that has none yet', () => {
    const fresh = (minutes: number) => ({ counting: ago(minutes), worker: undefined, backup: undefined });
    expect(partsDown(well({}, fresh(5)), NOW)).toEqual([]);
    expect(partsDown(well({}, fresh(11)), NOW)).toEqual(['worker']);
    expect(partsDown(well({}, fresh(37 * HOURS)), NOW)).toEqual(['worker', 'backup']);
  });

  it('count emails from the last one that couldn’t go out until one does', () => {
    expect(partsDown(well({}, { emailSent: ago(300) }), NOW)).toEqual([]);
    expect(partsDown(well({}, { emailSent: ago(300), emailFailed: ago(20) }), NOW)).toEqual(['emails']);
    expect(partsDown(well({}, { emailFailed: ago(20) }), NOW)).toEqual(['emails']);
    expect(partsDown(well({}, { emailSent: ago(2), emailFailed: ago(20) }), NOW)).toEqual([]);
    // Turned off since: they are among what is still to set up.
    expect(partsDown(well({ emails: false }, { emailFailed: ago(20) }), NOW)).toEqual([]);
  });

  it('say nothing of a disk that can’t be read', () => {
    expect(partsDown(well({ disk: null }), NOW)).toEqual([]);
  });
});

describe('a service that watches', () => {
  it('is one that asked in the last day', () => {
    expect(isWatched({}, NOW)).toBe(false);
    expect(isWatched({ watched: ago(4) }, NOW)).toBe(true);
    expect(isWatched({ watched: ago(24 * HOURS + 1) }, NOW)).toBe(false);
  });
});
