import { describe, expect, it } from 'vitest';
import { riyadhMoment } from '@/domain/calendar';
import { dayOfMark, dayRecord, isSpot, metresBetween, readSpot, zoneCheck, type DayAsked, type Mark } from './attendance';
import { planOf, type PlaceHours } from './hours';

const DAY = '2026-12-20', TODAY = '2026-12-22';
const HOURS: PlaceHours = { periods: [{ from: '08:00', to: '12:00' }, { from: '16:00', to: '20:00' }], ramadan: null, offDays: [5], grace: 10 };
const at = (day: string, time: string) => new Date(riyadhMoment(day).getTime() + (Number(time.slice(0, 2)) * 60 + Number(time.slice(3))) * 60_000);
const marks = (day: string, ...list: [Mark['kind'], string][]): Mark[] => list.map(([kind, time]) => ({ kind, at: at(day, time) }));
const judge = (more: Partial<DayAsked> = {}, now = at(TODAY, '09:00')) => {
  const day = more.day ?? DAY;
  return dayRecord({ day, plan: planOf(HOURS, day, false), marks: [], leave: false, followed: true, grace: HOURS.grace, ...more }, TODAY, now);
};

describe('how a day is judged', () => {
  it('is present within the minutes allowed, and late by all its minutes after them', () => {
    expect(judge({ marks: marks(DAY, ['in', '08:10'], ['out', '20:05']) })).toMatchObject({ state: 'present', late: 0, overtime: 0 });
    expect(judge({ marks: marks(DAY, ['in', '08:11'], ['out', '20:00']) })).toMatchObject({ state: 'late', late: 11 });
  });

  it('is absent only once the day is over with nothing marked', () => {
    expect(judge().state).toBe('absent');
    expect(judge({ day: TODAY }, at(TODAY, '08:05')).state).toBe('waiting');
    expect(judge({ day: TODAY }, at(TODAY, '08:11')).state).toBe('missing');
    expect(judge({ day: '2026-12-23' }).state).toBe('none');
  });

  it('asks nothing of a day off, a day of leave, a branch without hours, or somebody nobody follows', () => {
    expect(judge({ day: '2026-12-18' }).state).toBe('off');
    expect(judge({ leave: true }).state).toBe('leave');
    expect(judge({ plan: null }).state).toBe('none');
    expect(judge({ followed: false }).state).toBe('none');
  });

  it('counts what was worked after the day’s end, once it is more than leaving a little late', () => {
    expect(judge({ marks: marks(DAY, ['in', '08:00'], ['out', '20:14']) }).overtime).toBe(0);
    expect(judge({ marks: marks(DAY, ['in', '08:00'], ['out', '12:00'], ['in', '16:00'], ['out', '21:30']) }).overtime).toBe(90);
    // On a day off every minute is, and it isn't late.
    expect(judge({ day: '2026-12-18', marks: marks('2026-12-18', ['in', '17:00'], ['out', '20:00']) })).toMatchObject({ state: 'present', late: 0, overtime: 180 });
    // Nobody said when they left: nothing is counted for them.
    expect(judge({ marks: marks(DAY, ['in', '08:00']) })).toMatchObject({ state: 'present', overtime: 0, outAt: null, inNow: false });
  });

  it('says who is in now', () => {
    expect(judge({ day: TODAY, marks: marks(TODAY, ['in', '08:00']) }, at(TODAY, '09:00'))).toMatchObject({ inNow: true, outAt: null });
    expect(judge({ day: TODAY, marks: marks(TODAY, ['in', '08:00'], ['out', '08:30']) }, at(TODAY, '09:00'))).toMatchObject({ inNow: false, outAt: at(TODAY, '08:30') });
  });

  it('gives a mark after midnight to the shift it ends', () => {
    const night = { day: DAY, plan: planOf({ ...HOURS, periods: [{ from: '20:00', to: '02:00' }] }, DAY, false) };
    expect(dayOfMark(at('2026-12-21', '01:55'), '2026-12-21', night)).toBe(DAY);
    expect(dayOfMark(at('2026-12-21', '19:50'), '2026-12-21', night)).toBe('2026-12-21');
    expect(dayOfMark(at('2026-12-21', '01:55'), '2026-12-21', { day: DAY, plan: planOf(HOURS, DAY, false) })).toBe('2026-12-21');
  });
});

describe('the shop’s zone', () => {
  const shop = { lat: 24.7136, lng: 46.6753 };

  it('measures metres along the ground', () => {
    expect(metresBetween(shop, shop)).toBe(0);
    expect(metresBetween(shop, { lat: 24.7145, lng: 46.6753 })).toBe(100);
    expect(metresBetween(shop, { lat: 21.4858, lng: 39.1925 })).toBeGreaterThan(800_000);
  });

  it('gives a phone some of its own doubt, and refuses one that doesn’t know where it is', () => {
    const near = { lat: 24.7145, lng: 46.6753 };
    expect(zoneCheck(shop, 80, { ...near, accuracy: 10 })).toEqual({ ok: false, reason: 'far', distance: 100 });
    expect(zoneCheck(shop, 80, { ...near, accuracy: 25 })).toEqual({ ok: true, distance: 100 });
    expect(zoneCheck(shop, 80, { lat: 24.7181, lng: 46.6753, accuracy: 190 })).toMatchObject({ ok: false, reason: 'far' });
    expect(zoneCheck(shop, 80, { ...shop, accuracy: 900 })).toMatchObject({ ok: false, reason: 'unsure' });
    expect(zoneCheck(shop, 80, { ...shop, accuracy: Number.NaN })).toMatchObject({ ok: false, reason: 'unsure' });
  });

  it('reads a place typed as two numbers or pasted from Google Maps, and nothing else', () => {
    expect(readSpot('24.7136, 46.6753')).toEqual(shop);
    expect(readSpot(' 24.7136،46.6753 ')).toEqual(shop);
    expect(readSpot('https://www.google.com/maps/place/Al+Noor/@24.7100,46.6700,17z/data=!3m1!4b1!4m6!3m5!8m2!3d24.7136!4d46.6753')).toEqual(shop);
    expect(readSpot('https://maps.google.com/?q=24.7136%2C46.6753')).toEqual(shop);
    for (const wrong of ['', 'Olaya Street', 'https://maps.app.goo.gl/abc', '95.10, 46.67', '24, 46']) expect(readSpot(wrong)).toBeNull();
    expect(isSpot({ lat: 91, lng: 0 })).toBe(false);
  });
});
