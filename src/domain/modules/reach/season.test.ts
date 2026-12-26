import { describe, expect, it } from 'vitest';
import type { Weekday } from '../../calendar';
import { checkLastDay, eidClosed, fromLastYear, nextEid, orderBy, seasonPlan, workDaysTo } from './season';

const WEEK: readonly Weekday[] = [6, 0, 1, 2, 3, 4];
const EIDS = [
  { eid: 'adha' as const, day: '2027-05-16' },
  { eid: 'fitr' as const, day: '2027-03-09' },
  { eid: 'fitr' as const, day: '2026-03-20' },
];

describe('the workshop before Eid', () => {
  it('is about the soonest Eid ahead', () => {
    expect(nextEid(EIDS, '2026-12-26')).toEqual({ eid: 'fitr', day: '2027-03-09' });
    expect(nextEid(EIDS, '2027-03-09')).toEqual({ eid: 'adha', day: '2027-05-16' });
    expect(nextEid(EIDS, '2027-05-16')).toBeNull();
  });

  it('counts the working days left, today and the last one among them', () => {
    // Saturday to the Friday after it: six, Friday being the day off.
    expect(workDaysTo('2026-12-26', '2027-01-01', WEEK)).toBe(6);
    expect(workDaysTo('2026-12-26', '2026-12-26', WEEK)).toBe(1);
    expect(workDaysTo('2026-12-26', '2026-12-25', WEEK)).toBe(0);
    expect(workDaysTo('2026-12-25', '2026-12-25', [])).toBe(1);
  });

  it('says what the workshop can still take', () => {
    // Sewn by 7 March: from 26 December, 62 working days of 10 pieces.
    const plan = seasonPlan({ today: '2026-12-26', eid: '2027-03-09', week: WEEK, perDay: 10, booked: 100, toCome: 400 });
    expect(plan).toEqual({ days: 62, capacity: 620, booked: 100, toCome: 400, spare: 120, room: 520, fullOn: null });
  });

  it('says how many are too many, and the day it is full', () => {
    const plan = seasonPlan({ today: '2026-12-26', eid: '2027-03-09', week: WEEK, perDay: 10, booked: 120, toCome: 1000 });
    expect(plan.spare).toBe(-500);
    expect(plan.room).toBe(500);
    // Half of what is to come fits: half of the 71 days until 7 March.
    expect(plan.fullOn).toBe('2027-01-30');
  });

  it('doesn’t guess what nobody told it', () => {
    expect(seasonPlan({ today: '2026-12-26', eid: '2027-03-09', week: WEEK, perDay: 10, booked: 100, toCome: null }).spare).toBeNull();
    const nobody = seasonPlan({ today: '2026-12-26', eid: '2027-03-09', week: WEEK, perDay: 0, booked: 100, toCome: 50 });
    expect([nobody.capacity, nobody.spare, nobody.fullOn, nobody.room]).toEqual([0, null, null, 0]);
    expect(fromLastYear(0)).toBeNull();
    expect(fromLastYear(300)).toBe(330);
  });

  it('is full already when more is promised than it can sew', () => {
    const plan = seasonPlan({ today: '2027-03-01', eid: '2027-03-09', week: WEEK, perDay: 10, booked: 90, toCome: 20 });
    expect([plan.days, plan.capacity, plan.room, plan.spare, plan.fullOn]).toEqual([6, 60, 0, -50, '2027-03-01']);
  });

  it('closes its orders after the last day, until Eid', () => {
    expect(checkLastDay('2026-12-25', '2026-12-26', '2027-03-09')).toBe('past');
    expect(checkLastDay('2027-03-09', '2026-12-26', '2027-03-09')).toBe('afterEid');
    expect(checkLastDay('2027-02-27', '2026-12-26', '2027-03-09')).toBe('ok');
    const season = { eid: '2027-03-09', lastDay: '2027-02-27' };
    expect(['2027-02-27', '2027-02-28', '2027-03-08', '2027-03-09'].map((d) => eidClosed(season, d))).toEqual([false, true, true, false]);
  });

  it('says by when to order for an occasion', () => {
    // Ready on Thursday 28 January: taken on Saturday the 23rd, it has five working days.
    expect(orderBy('2027-01-31', 5, WEEK)).toBe('2027-01-23');
    // One more: Friday the 22nd, from which Saturday is the first of them.
    expect(orderBy('2027-01-31', 6, WEEK)).toBe('2027-01-22');
    expect(orderBy('2027-01-31', 0, WEEK)).toBe('2027-01-28');
  });
});
