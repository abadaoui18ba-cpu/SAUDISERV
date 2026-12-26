import { describe, expect, it } from 'vitest';
import { cardState, NEEDS, OFFER_KINDS, offerHolds, type OrderFacts } from './card';

const order = (more: Partial<OrderFacts> = {}): OrderFacts => ({ company: false, today: '2026-12-26', lastOrder: null, familyLately: false, earned: 0, ...more });

describe('the offers', () => {
  it('holds each by its own condition', () => {
    const holds = (o: OrderFacts) => OFFER_KINDS.filter((kind) => offerHolds({ kind, until: null }, o));
    expect(holds(order())).toEqual(['every', 'until']);
    expect(holds(order({ familyLately: true, lastOrder: '2026-12-26' }))).toEqual(['every', 'family', 'until']);
    expect(holds(order({ lastOrder: '2026-06-28' }))).toEqual(['every', 'until', 'back']);
    expect(holds(order({ lastOrder: '2026-06-29' }))).toEqual(['every', 'until']);
    expect(holds(order({ earned: 1, lastOrder: '2026-12-01' }))).toEqual(['every', 'until', 'card']);
    // A company's price is agreed with it.
    expect(holds(order({ company: true, familyLately: true, earned: 1, lastOrder: '2026-01-01' }))).toEqual([]);
  });

  it('holds none after its last day', () => {
    expect(offerHolds({ kind: 'until', until: '2026-12-26' }, order())).toBe(true);
    expect(offerHolds({ kind: 'until', until: '2026-12-25' }, order())).toBe(false);
    expect(offerHolds({ kind: 'card', until: '2026-12-25' }, order({ earned: 2 }))).toBe(false);
  });

  it('asks for the number and the last day where they mean something', () => {
    expect(OFFER_KINDS.filter((k) => NEEDS[k].every)).toEqual(['every', 'card']);
    expect(OFFER_KINDS.filter((k) => NEEDS[k].until === 'required')).toEqual(['until']);
  });
});

describe('the loyalty card', () => {
  const none = { delivered: 0, used: 0 };
  it('fills with the thobes handed over, and earns one when it is full', () => {
    expect(cardState(6, 0, none)).toEqual({ filled: 0, every: 6, earned: 0 });
    expect(cardState(6, 4, none)).toEqual({ filled: 4, every: 6, earned: 0 });
    expect(cardState(6, 6, none)).toEqual({ filled: 0, every: 6, earned: 1 });
    expect(cardState(6, 13, none)).toEqual({ filled: 1, every: 6, earned: 2 });
  });

  it('gives each once, and the one given doesn’t count for the next', () => {
    // Taken in an order still in the workshop: gone from the card at once.
    expect(cardState(6, 6, { delivered: 0, used: 6 })).toEqual({ filled: 0, every: 6, earned: 0 });
    // Handed over: seven thobes, one of them the card's.
    expect(cardState(6, 7, { delivered: 1, used: 6 })).toEqual({ filled: 0, every: 6, earned: 0 });
    expect(cardState(6, 9, { delivered: 1, used: 6 })).toEqual({ filled: 2, every: 6, earned: 0 });
    // An order counted before was cancelled since: nobody owes one back.
    expect(cardState(6, 3, { delivered: 0, used: 6 })).toEqual({ filled: 0, every: 6, earned: 0 });
  });

  it('made longer or shorter, neither takes back what was counted nor gives a gift twice', () => {
    // Six thobes and their gift, then the card asks for ten: the next comes after ten more, not fourteen.
    expect(cardState(10, 7, { delivered: 1, used: 6 })).toEqual({ filled: 0, every: 10, earned: 0 });
    expect(cardState(10, 11, { delivered: 1, used: 6 })).toEqual({ filled: 4, every: 10, earned: 0 });
    expect(cardState(10, 17, { delivered: 1, used: 6 })).toEqual({ filled: 0, every: 10, earned: 1 });
    // Ten and their gift, then five: the same ten don't earn a second one.
    expect(cardState(5, 10, { delivered: 0, used: 10 })).toEqual({ filled: 0, every: 5, earned: 0 });
    expect(cardState(5, 16, { delivered: 1, used: 10 })).toEqual({ filled: 0, every: 5, earned: 1 });
  });
});
