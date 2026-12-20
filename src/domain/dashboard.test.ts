import { describe, expect, it } from 'vitest';
import {
  axisTicks,
  dayFigures,
  greetingAt,
  needsAttention,
  overloads,
  seasonNotice,
  waitsForCustomer,
  weeklySales,
  weekStart,
  type AssignedPiece,
  type OpenOrder,
  type StageWorker,
} from './dashboard';
import type { OrderState } from './order';

const TODAY = '2026-12-20';
const order = (number: number, state: OrderState, promisedOn: string, pieces = 1, balance = 0): OpenOrder => ({ number, state, promisedOn, pieces, balance });

describe('the day’s figures', () => {
  it('counts open orders, the pieces still in work, due today, late, at risk and ready with what is left to collect', () => {
    const figures = dayFigures(
      [
        order(1001, 'inProduction', '2026-12-24', 2),
        order(1002, 'notStarted', TODAY, 1),
        order(1003, 'late', '2026-12-18', 3),
        order(1004, 'atRisk', '2026-12-21', 1),
        order(1005, 'ready', TODAY, 2, 15000),
        order(1006, 'ready', '2026-12-10', 1, 0),
      ],
      TODAY,
    );
    expect(figures).toEqual({ open: { orders: 6, pieces: 7 }, dueToday: 1, late: 1, atRisk: 1, ready: { orders: 2, toCollect: 15000 } });
  });

  it('leaves out cancelled and delivered orders, and is all zero for a new shop', () => {
    expect(dayFigures([order(1, 'cancelled', TODAY), order(2, 'delivered', TODAY)], TODAY)).toEqual(dayFigures([], TODAY));
    expect(dayFigures([], TODAY)).toEqual({ open: { orders: 0, pieces: 0 }, dueToday: 0, late: 0, atRisk: 0, ready: { orders: 0, toCollect: 0 } });
  });
});

describe('what needs attention', () => {
  it('lists late orders, then at risk, then ready ones uncollected more than three days after their date, each the earliest first', () => {
    const list = needsAttention(
      [
        order(1010, 'ready', '2026-12-16'),
        order(1011, 'ready', '2026-12-17'),
        order(1012, 'atRisk', '2026-12-21'),
        order(1013, 'late', '2026-12-19'),
        order(1014, 'late', '2026-12-12'),
        order(1015, 'inProduction', '2026-12-30'),
        order(1016, 'atRisk', '2026-12-20'),
      ],
      TODAY,
    );
    expect(list.map((a) => [a.order.number, a.reason])).toEqual([
      [1014, 'late'],
      [1013, 'late'],
      [1016, 'atRisk'],
      [1012, 'atRisk'],
      [1010, 'uncollected'],
    ]);
  });

  it('puts orders of the same day in number order and has nothing when all is on time', () => {
    expect(needsAttention([order(1021, 'late', '2026-12-19'), order(1020, 'late', '2026-12-19')], TODAY).map((a) => a.order.number)).toEqual([1020, 1021]);
    expect(needsAttention([order(1, 'inProduction', '2026-12-25'), order(2, 'ready', TODAY)], TODAY)).toEqual([]);
  });
});

describe('sales by week', () => {
  it('starts a week on Saturday', () => {
    expect(weekStart('2026-12-19')).toBe('2026-12-19'); // Saturday
    expect(weekStart('2026-12-20')).toBe('2026-12-19');
    expect(weekStart('2026-12-25')).toBe('2026-12-19'); // Friday
    expect(weekStart('2026-12-26')).toBe('2026-12-26');
    expect(weekStart('2027-01-01')).toBe('2026-12-26');
  });

  it('adds the days into twelve weeks ending with this one, and leaves out older and later days', () => {
    const weeks = weeklySales(
      [
        { day: '2026-12-19', amount: 100 },
        { day: TODAY, amount: 50 },
        { day: '2026-12-18', amount: 70 },
        { day: '2026-10-03', amount: 5 },
        { day: '2026-10-02', amount: 999 },
        { day: '2026-12-21', amount: 999 },
      ],
      TODAY,
    );
    expect(weeks).toHaveLength(12);
    expect(weeks[0]).toEqual({ start: '2026-10-03', amount: 5 });
    expect(weeks[10]).toEqual({ start: '2026-12-12', amount: 70 });
    expect(weeks[11]).toEqual({ start: '2026-12-19', amount: 150 });
    expect(weeks.slice(1, 10).every((w) => w.amount === 0)).toBe(true);
  });
});

describe('the axis', () => {
  it('climbs from zero in round steps to at least the top', () => {
    expect(axisTicks(9200)).toEqual([0, 2000, 4000, 6000, 8000, 10000]);
    expect(axisTicks(8000)).toEqual([0, 2000, 4000, 6000, 8000]);
    expect(axisTicks(41000)).toEqual([0, 10000, 20000, 30000, 40000, 50000]);
    expect(axisTicks(130)).toEqual([0, 50, 100, 150]);
    expect(axisTicks(1)).toEqual([0, 0.2, 0.4, 0.6, 0.8, 1]);
    expect(axisTicks(9200, 4)).toEqual([0, 5000, 10000]);
  });

  it('is only zero when there is nothing', () => {
    expect(axisTicks(0)).toEqual([0]);
    expect(axisTicks(-5)).toEqual([0]);
  });
});

describe('an overloaded worker', () => {
  const worker = (id: string, pieces: number, capacity: number | null = 4, active = true, stage: StageWorker['stage'] = 'sew'): StageWorker => ({ id, stage, pieces, capacity, active });
  const piece = (itemId: string, quantity: number, promisedOn = '2026-12-28', assigneeId = 'rafiq', stage: AssignedPiece['stage'] = 'sew', orderNumber = 1000): AssignedPiece => ({
    itemId,
    orderNumber,
    stage,
    assigneeId,
    quantity,
    promisedOn,
  });

  it('suggests moving the busy worker’s biggest piece to the stage’s least busy one', () => {
    const found = overloads([worker('rafiq', 18), worker('salim', 3), worker('hamid', 6)], [piece('a', 2), piece('b', 5), piece('c', 3)]);
    expect(found).toHaveLength(1);
    expect(found[0]).toMatchObject({ stage: 'sew', busy: { id: 'rafiq' }, free: { id: 'salim' }, days: 5, move: { itemId: 'b' } });
  });

  it('needs more than four days of work on one side and less than two on the other', () => {
    expect(overloads([worker('rafiq', 16), worker('salim', 3)], [piece('a', 2)])).toEqual([]);
    expect(overloads([worker('rafiq', 17), worker('salim', 8)], [piece('a', 2)])).toEqual([]);
    expect(overloads([worker('rafiq', 17), worker('salim', 7)], [piece('a', 2)])).toHaveLength(1);
  });

  it('weighs work against each worker’s own capacity', () => {
    // 12 pieces at 2 a day are 6 days; 10 pieces at 10 a day are one.
    const found = overloads([worker('rafiq', 12, 2), worker('salim', 10, 10)], [piece('a', 1)]);
    expect(found[0]).toMatchObject({ busy: { id: 'rafiq' }, free: { id: 'salim' }, days: 6 });
  });

  it('never moves a piece that would leave the other worker busier, and picks the earliest promised among equals', () => {
    expect(overloads([worker('rafiq', 17), worker('salim', 0)], [piece('huge', 17)])).toEqual([]);
    const found = overloads([worker('rafiq', 17), worker('salim', 0)], [piece('huge', 17), piece('late', 3, '2026-12-30'), piece('soon', 3, '2026-12-22')]);
    expect(found[0]?.move.itemId).toBe('soon');
  });

  it('leaves out inactive workers, those without a capacity, other stages and a stage of one', () => {
    expect(overloads([worker('rafiq', 18), worker('salim', 0, 4, false)], [piece('a', 2)])).toEqual([]);
    expect(overloads([worker('rafiq', 18), worker('salim', 0, null)], [piece('a', 2)])).toEqual([]);
    expect(overloads([worker('rafiq', 18), worker('imran', 0, 4, true, 'cut')], [piece('a', 2)])).toEqual([]);
    expect(overloads([worker('rafiq', 18)], [piece('a', 2)])).toEqual([]);
  });

  it('looks at every stage', () => {
    const found = overloads(
      [worker('imran', 30, 5, true, 'cut'), worker('omar', 1, 5, true, 'cut'), worker('rafiq', 18), worker('salim', 3)],
      [piece('x', 4, '2026-12-28', 'imran', 'cut'), piece('y', 2)],
    );
    expect(found.map((f) => [f.stage, f.move.itemId])).toEqual([
      ['cut', 'x'],
      ['sew', 'y'],
    ]);
  });
});

describe('a design waiting for the customer', () => {
  it('is worth a reminder a day after it was sent', () => {
    const sent = new Date('2026-12-19T10:00:00Z');
    expect(waitsForCustomer(sent, new Date('2026-12-20T09:59:00Z'))).toBe(false);
    expect(waitsForCustomer(sent, new Date('2026-12-20T10:00:00Z'))).toBe(true);
  });
});

describe('the season', () => {
  const ramadan = { starts: '2027-02-08', eid: '2027-03-09' };

  it('counts down to Ramadan from 120 days before it', () => {
    expect(seasonNotice(TODAY, ramadan)).toEqual({ kind: 'ramadan', days: 50 });
    expect(seasonNotice('2027-02-07', ramadan)).toEqual({ kind: 'ramadan', days: 1 });
    expect(seasonNotice('2026-10-12', ramadan)).toEqual({ kind: 'ramadan', days: 119 });
    expect(seasonNotice('2026-10-11', ramadan)).toBeNull();
  });

  it('counts down to Eid al-Fitr once Ramadan has begun, and says nothing after it', () => {
    expect(seasonNotice('2027-02-08', ramadan)).toEqual({ kind: 'eid', days: 29 });
    expect(seasonNotice('2027-03-08', ramadan)).toEqual({ kind: 'eid', days: 1 });
    expect(seasonNotice('2027-03-09', ramadan)).toBeNull();
    expect(seasonNotice(TODAY, null)).toBeNull();
  });
});

describe('the greeting', () => {
  it('follows the time in Riyadh, three hours ahead of UTC', () => {
    expect(greetingAt(new Date('2026-12-20T05:30:00Z'))).toBe('morning');
    expect(greetingAt(new Date('2026-12-20T08:59:00Z'))).toBe('morning');
    expect(greetingAt(new Date('2026-12-20T09:00:00Z'))).toBe('afternoon');
    expect(greetingAt(new Date('2026-12-20T14:00:00Z'))).toBe('evening');
    expect(greetingAt(new Date('2026-12-20T21:30:00Z'))).toBe('morning');
  });
});
