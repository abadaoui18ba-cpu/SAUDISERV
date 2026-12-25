import { describe, expect, it } from 'vitest';
import { isWaste, matchesOf, OFF_REASONS, sourceOf, type StudioCloth } from './cloth';

const white: StudioCloth = { cloth: 'jp', colour: 'W-01', pattern: 'plain' };
const cloths = [
  { id: 'a', studio: white },
  { id: 'b', studio: { ...white, colour: 'C-11' } },
  { id: 'c', studio: null },
];

describe('the cloth of an order', () => {
  it('is found by its design when the shop has one such cloth', () => {
    expect(matchesOf(white, cloths).map((c) => c.id)).toEqual(['a']);
    expect(matchesOf({ ...white, pattern: 'twill' }, cloths)).toEqual([]);
    expect(matchesOf(null, cloths)).toEqual([]);
    expect(sourceOf(null, [{ id: 'a' }])).toEqual({ kind: 'cloth', clothId: 'a', said: false });
  });

  it('is asked for when the shop has two such cloths, or none', () => {
    expect(sourceOf(null, [{ id: 'a' }, { id: 'd' }])).toEqual({ kind: 'ask', matches: ['a', 'd'] });
    expect(sourceOf({ source: null, clothId: null }, [])).toEqual({ kind: 'ask', matches: [] });
  });

  it('is what someone said, whatever the design', () => {
    expect(sourceOf({ source: 'cloth', clothId: 'b' }, [{ id: 'a' }])).toEqual({ kind: 'cloth', clothId: 'b', said: true });
    expect(sourceOf({ source: 'own', clothId: null }, [{ id: 'a' }])).toEqual({ kind: 'own' });
    expect(sourceOf({ source: 'none', clothId: null }, [{ id: 'a' }])).toEqual({ kind: 'none' });
  });

  it('is wasted when it is thrown away, not when it goes back or was never there', () => {
    expect(OFF_REASONS.filter(isWaste)).toEqual(['offcut', 'damaged']);
    expect(isWaste(null)).toBe(false);
  });
});
