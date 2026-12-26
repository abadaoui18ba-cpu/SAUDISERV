import { describe, expect, it } from 'vitest';
import { holidays, isClosure, readClosed, stretchesOf } from './closures';

describe('the days a shop is closed', () => {
  it('reads them, in their order and not too many', () => {
    expect(readClosed('2027-03-09', '2027-03-12')).toEqual({ fromDay: '2027-03-09', toDay: '2027-03-12' });
    expect(readClosed('2027-03-09', '2027-03-09')).toEqual({ fromDay: '2027-03-09', toDay: '2027-03-09' });
    expect(readClosed('', '2027-03-12')).toEqual({ problem: 'invalid', field: 'from' });
    expect(readClosed('2027-03-09', '2027-02-30')).toEqual({ problem: 'invalid', field: 'to' });
    expect(readClosed('2027-03-09', '2027-03-08')).toEqual({ problem: 'order', field: 'to' });
    expect(readClosed('2027-01-01', '2027-03-01')).toEqual({ fromDay: '2027-01-01', toDay: '2027-03-01' });
    expect(readClosed('2027-01-01', '2027-03-02')).toEqual({ problem: 'long', field: 'to' });
    expect([isClosure('fitr'), isClosure('eid'), isClosure(null)]).toEqual([true, false, false]);
  });

  it('knows the year’s holidays as they are usually kept', () => {
    const eids = [{ eid: 'fitr' as const, day: '2027-03-09' }, { eid: 'adha' as const, day: '2027-05-16' }];
    expect(holidays('2027-01-01', '2027-12-31', eids)).toEqual([
      { kind: 'founding', fromDay: '2027-02-22', toDay: '2027-02-22' }, { kind: 'fitr', fromDay: '2027-03-09', toDay: '2027-03-12' },
      { kind: 'adha', fromDay: '2027-05-15', toDay: '2027-05-18' }, { kind: 'national', fromDay: '2027-09-23', toDay: '2027-09-23' },
    ]);
    // One that has begun is still there; one that is over isn't.
    expect(holidays('2027-03-12', '2027-05-01', eids).map((h) => h.kind)).toEqual(['fitr']);
    expect(holidays('2027-03-13', '2027-05-01', eids)).toEqual([]);
    expect(holidays('2026-12-20', '2027-02-28', []).map((h) => h.fromDay)).toEqual(['2027-02-22']);
  });

  it('puts days that follow each other together', () => {
    expect(stretchesOf(['2026-12-31', '2027-01-01', '2026-12-28', '2026-12-31'])).toEqual([{ fromDay: '2026-12-28', toDay: '2026-12-28' }, { fromDay: '2026-12-31', toDay: '2027-01-01' }]);
    expect(stretchesOf([])).toEqual([]);
  });
});
