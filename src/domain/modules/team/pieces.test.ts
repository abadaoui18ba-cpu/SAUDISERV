import { describe, expect, it } from 'vitest';
import { riyadhMoment } from '../../calendar';
import { paidFor, stagesOwed, type StageEvent } from './pieces';

const at = (day: number) => riyadhMoment(`2026-12-${String(day).padStart(2, '0')}`, '12:00');
const event = (kind: StageEvent['kind'], day: number, workerId: string | null = null, stage = 'sew'): StageEvent => ({ kind, stage, workerId, at: at(day) });
const owed = (events: StageEvent[], who: string, from: number, to: number) => stagesOwed(events, who, riyadhMoment(`2026-12-${String(from).padStart(2, '0')}`), riyadhMoment(`2026-12-${String(to).padStart(2, '0')}`));

describe('who is paid for a stage of a piece', () => {
  it('is whoever finished it, once', () => {
    const events = [event('stage_done', 2, 'salim', 'cut'), event('stage_done', 3, 'rafiq')];
    expect([...paidFor(events)].map(([stage, s]) => [stage, s.workerId])).toEqual([['cut', 'salim'], ['sew', 'rafiq']]);
    expect([owed(events, 'rafiq', 1, 10), owed(events, 'rafiq', 4, 10), owed(events, 'salim', 1, 10), owed(events, 'nobody', 1, 10)]).toEqual([1, 0, 1, 0]);
  });

  it('stays the first one’s when it is mended, by them or by another', () => {
    const events = [event('stage_done', 3, 'rafiq'), event('stage_redone', 5, 'rafiq'), event('stage_redone', 7, 'salim')];
    expect([owed(events, 'rafiq', 1, 10), owed(events, 'rafiq', 4, 10), owed(events, 'salim', 1, 10)]).toEqual([1, 0, 0]);
  });

  it('is of whoever finishes it then, once it was moved back: finished by mistake is not finished', () => {
    const again = [event('stage_done', 3, 'rafiq'), event('stage_back', 4), event('stage_done', 5, 'rafiq')];
    expect(owed(again, 'rafiq', 1, 10)).toBe(1);
    const other = [event('stage_done', 3, 'rafiq'), event('stage_back', 4), event('stage_done', 5, 'salim')];
    expect([owed(other, 'rafiq', 1, 10), owed(other, 'salim', 1, 10)]).toEqual([0, 1]);
  });

  it('takes back what was paid before for a stage that turned out not to be theirs, and never pays it twice', () => {
    const events = [event('stage_done', 3, 'rafiq'), event('stage_back', 12), event('stage_done', 13, 'salim')];
    expect([owed(events, 'rafiq', 1, 10), owed(events, 'rafiq', 10, 20), owed(events, 'salim', 10, 20)]).toEqual([1, -1, 1]);
    const same = [event('stage_done', 3, 'rafiq'), event('stage_back', 12), event('stage_done', 13, 'rafiq')];
    expect([owed(same, 'rafiq', 1, 10), owed(same, 'rafiq', 10, 20)]).toEqual([1, 0]);
  });

  it('is nobody’s when nobody was said', () => {
    expect(paidFor([event('stage_done', 3)]).size).toBe(0);
  });
});
