import { describe, expect, it } from 'vitest';
import { bestOffer, discountOf, offerCut, offerPieces, readDiscountName } from './offer';

const off = (percent: number, every: number | null = null, most: number | null = null) => ({ percent, every, most });

describe('an offer on an order', () => {
  it('goes to every piece, to one of every so many, or to no more than what is left', () => {
    expect(offerPieces(off(10), 3)).toBe(3);
    expect(offerPieces(off(100, 5), 4)).toBe(0);
    expect(offerPieces(off(100, 5), 5)).toBe(1);
    expect(offerPieces(off(100, 5), 11)).toBe(2);
    expect(offerPieces(off(100, null, 1), 3)).toBe(1);
    expect(offerPieces(off(100, null, 0), 3)).toBe(0);
    expect(offerPieces(off(100, null, 4), 3)).toBe(3);
  });

  it('takes a share of each piece, to the riyal, and never more than the piece costs', () => {
    expect(offerCut(off(15), 23_000, 2)).toBe(7_000);
    expect(offerCut(off(10), 28_000, 1)).toBe(2_800);
    expect(offerCut(off(100, 5), 28_050, 5)).toBe(28_050);
    expect(offerCut(off(99), 40, 1)).toBe(0);
    expect(offerCut(off(99), 60, 1)).toBe(60);
    expect(offerCut(off(50), 0, 4)).toBe(0);
  });

  it('is the best of those the order may take', () => {
    const tenth = { id: 'a', ...off(10) }, fifth = { id: 'b', ...off(100, 5) }, card = { id: 'c', ...off(100, null, 1) };
    expect(bestOffer([tenth, fifth], 25_000, 4)?.id).toBe('a');
    expect(bestOffer([tenth, fifth], 25_000, 5)?.id).toBe('b');
    expect(bestOffer([fifth, card], 25_000, 5)?.id).toBe('b');
    expect(bestOffer([fifth], 25_000, 4)).toBeNull();
    expect(bestOffer([tenth], 0, 4)).toBeNull();
    expect(bestOffer([], 25_000, 4)).toBeNull();
  });

  it('is named on the piece in both languages', () => {
    expect(readDiscountName({ ar: 'الأب وأولاده', en: 'Father and sons' })).toEqual({ ar: 'الأب وأولاده', en: 'Father and sons' });
    expect(readDiscountName({ ar: 'الأب وأولاده', en: '' })).toEqual({ ar: 'الأب وأولاده', en: null });
    expect(readDiscountName(null)).toBeNull();
    expect(readDiscountName({ en: 'x' })).toBeNull();
    expect(readDiscountName('x')).toBeNull();
    expect(discountOf({ discount: 7_000, discountName: { ar: 'الأب وأولاده' } })).toEqual({ amount: 7_000, nameAr: 'الأب وأولاده', nameEn: null });
    expect(discountOf({ discount: 0, discountName: null })).toBeNull();
  });
});
