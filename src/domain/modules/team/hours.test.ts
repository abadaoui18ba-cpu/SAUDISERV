import { describe, expect, it } from 'vitest';
import { hoursNotes, minutesIn, planOf, readPeriods, stretchOf, type PlaceHours } from './hours';

const split = [{ from: '08:00', to: '12:00' }, { from: '16:00', to: '20:00' }];

describe('a branch’s working hours', () => {
  it('reads one or two periods, in the order of the day, typed with any digits', () => {
    expect(readPeriods([{ from: '16:00', to: '20:00' }, { from: '08:00', to: '12:00' }])).toEqual({ periods: split });
    expect(readPeriods([{ from: '08:00', to: '12:00' }, { from: '', to: '' }])).toEqual({ periods: [split[0]] });
    expect(readPeriods([{ from: '', to: '' }])).toEqual({ problem: 'required' });
    expect(readPeriods([{ from: '', to: '' }], true)).toEqual({ periods: [] });
  });

  it('refuses half a period, one that lasts nothing, a third, and two that cross', () => {
    expect(readPeriods([{ from: '08:00', to: '' }])).toEqual({ problem: 'invalid' });
    expect(readPeriods([{ from: '08:00', to: '08:00' }])).toEqual({ problem: 'invalid' });
    expect(readPeriods([...split, { from: '21:00', to: '22:00' }])).toEqual({ problem: 'invalid' });
    expect(readPeriods([{ from: '08:00', to: '13:00' }, { from: '12:00', to: '20:00' }])).toEqual({ problem: 'overlap' });
    // The second goes past midnight into the first.
    expect(readPeriods([{ from: '01:00', to: '05:00' }, { from: '20:00', to: '02:00' }])).toEqual({ problem: 'overlap' });
  });

  it('counts one that goes past midnight', () => {
    expect(stretchOf({ from: '21:00', to: '01:00' })).toEqual({ start: 1260, end: 1500 });
    expect(minutesIn([{ from: '16:00', to: '18:00' }, { from: '21:00', to: '01:00' }])).toBe(6 * 60);
  });

  it('says when a day is longer than the law allows, and when it has no break', () => {
    expect(hoursNotes(split, false)).toEqual([]);
    expect(hoursNotes(split, true)).toEqual(['long']);
    expect(hoursNotes([{ from: '09:00', to: '15:00' }], false)).toEqual(['straight']);
    expect(hoursNotes([{ from: '08:00', to: '18:00' }], false)).toEqual(['long', 'straight']);
  });

  it('plans a day: off, of Ramadan when that has its own hours, or an ordinary one', () => {
    const hours: PlaceHours = { periods: split, ramadan: [{ from: '21:00', to: '02:00' }], offDays: [5], grace: 10 };
    expect(planOf(hours, '2026-12-20', false)).toEqual({ off: false, stretches: [{ start: 480, end: 720 }, { start: 960, end: 1200 }] });
    expect(planOf(hours, '2026-12-25', false)?.off).toBe(true);
    expect(planOf(hours, '2026-12-20', true)?.stretches).toEqual([{ start: 1260, end: 1560 }]);
    expect(planOf({ ...hours, ramadan: null }, '2026-12-20', true)?.stretches).toHaveLength(2);
    expect(planOf(null, '2026-12-20', false)).toBeNull();
  });
});
