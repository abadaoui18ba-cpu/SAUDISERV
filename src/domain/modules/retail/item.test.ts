import { describe, expect, it } from 'vitest';
import { ROLES } from '../../roles';
import { managesProducts, productTabs, sellsProducts } from './access';
import { amountOf, goodsInput, lineName, loudest, outOf, overBranches, parseGoods, readCode, readSizes, runsLow, seemsCode, shelfState, sizeName, sizesInput } from './item';
import { byShelf, GOODS_GROUPS, READY_ITEMS, readyItem } from './ready';

describe('who does what with the products', () => {
  it('lets the owner and the front desk sell, and the owner alone set prices', () => {
    expect(ROLES.filter(sellsProducts)).toEqual(['owner', 'reception']);
    expect(ROLES.filter(managesProducts)).toEqual(['owner']);
    expect(productTabs('owner')).toEqual(['items', 'sales', 'earned']);
    expect(productTabs('reception')).toEqual(['items', 'sales']);
    for (const role of ROLES) expect(productTabs(role).length > 0, role).toBe(sellsProducts(role));
  });
});

describe('the ready list', () => {
  it('names each item once, in both languages, in a group of its own order', () => {
    expect(READY_ITEMS).toHaveLength(36);
    expect(new Set(READY_ITEMS.map((r) => r.key)).size).toBe(36);
    expect(new Set(READY_ITEMS.map((r) => r.nameAr)).size).toBe(36);
    expect(new Set(READY_ITEMS.map((r) => r.nameEn)).size).toBe(36);
    for (const group of GOODS_GROUPS) expect(READY_ITEMS.some((r) => r.group === group), group).toBe(group !== 'other');
    for (const item of READY_ITEMS) expect(readSizes(sizesInput(item.sizes)), item.key).toEqual({ ok: true, sizes: [...item.sizes] });
  });

  it('never gives a price', () => {
    for (const item of READY_ITEMS) expect(Object.keys(item).sort(), item.key).toEqual(['group', 'key', 'nameAr', 'nameEn', 'sizes', 'unit']);
  });

  it('sells cloth by the metre, and the rest by the piece', () => {
    expect(READY_ITEMS.filter((r) => r.unit === 'metre').map((r) => r.key)).toEqual(['cloth']);
    expect(readyItem('shemagh')?.nameAr).toBe('شماغ');
    expect(readyItem('nothing')).toBeNull();
    expect(readyItem(null)).toBeNull();
  });

  it('puts a shop’s items in the order of the list, then its own by name', () => {
    const items = [
      { group: 'other', ready: null, nameAr: 'مسواك' }, { group: 'head', ready: null, nameAr: 'كوفية' }, { group: 'scent', ready: 'perfume', nameAr: 'عطر' },
      { group: 'head', ready: 'cap', nameAr: 'طاقية' }, { group: 'head', ready: 'shemagh', nameAr: 'شماغ أحمر' }, { group: 'head', ready: 'shemagh', nameAr: 'شماغ أبيض' },
    ];
    expect([...items].sort(byShelf).map((i) => i.nameAr)).toEqual(['شماغ أبيض', 'شماغ أحمر', 'طاقية', 'كوفية', 'عطر', 'مسواك']);
  });
});

describe('quantities and amounts', () => {
  it('counts pieces whole, and cloth in centimetres', () => {
    expect(parseGoods('12', 'piece')).toBe(12);
    expect(parseGoods('١٢', 'piece')).toBe(12);
    expect(parseGoods('2.5', 'piece')).toBeNull();
    expect(parseGoods('3.5', 'metre')).toBe(350);
    expect(parseGoods('٣٫٢٥', 'metre')).toBe(325);
    expect(parseGoods('3.555', 'metre')).toBeNull();
    expect(parseGoods('-1', 'piece')).toBeNull();
    expect(parseGoods('', 'piece')).toBeNull();
    expect(goodsInput(12, 'piece')).toBe('12');
    expect(goodsInput(350, 'metre')).toBe('3.5');
  });

  it('works out what so many come to', () => {
    expect(amountOf(12_500, 3, 'piece')).toBe(37_500);
    expect(amountOf(4_500, 350, 'metre')).toBe(15_750);
    expect(amountOf(3_333, 333, 'metre')).toBe(11_099);
  });
});

describe('sizes', () => {
  it('are typed with commas, on lines, or as numbers with spaces', () => {
    expect(readSizes('55، 58 ،60')).toEqual({ ok: true, sizes: ['55', '58', '60'] });
    expect(readSizes('S, M, L,')).toEqual({ ok: true, sizes: ['S', 'M', 'L'] });
    expect(readSizes('أحمر\nأبيض')).toEqual({ ok: true, sizes: ['أحمر', 'أبيض'] });
    expect(readSizes('٢٠ ٢٠٫٥ ٢١')).toEqual({ ok: true, sizes: ['20', '20.5', '21'] });
    expect(readSizes('أحمر غامق')).toEqual({ ok: true, sizes: ['أحمر غامق'] });
    expect(readSizes('  ')).toEqual({ ok: true, sizes: [] });
  });

  it('are refused when one is there twice, is too long, or there are too many', () => {
    expect(readSizes('M, L, m')).toEqual({ ok: false, reason: 'twice' });
    expect(readSizes('x'.repeat(21))).toEqual({ ok: false, reason: 'tooLong' });
    expect(readSizes(Array.from({ length: 31 }, (_, i) => String(i + 1)).join(','))).toEqual({ ok: false, reason: 'tooMany' });
  });

  it('go into the field as they came', () => {
    expect(sizesInput(['55', '58'])).toBe('55، 58');
    expect(sizesInput([null])).toBe('');
  });

  it('keep a barcode as a scanner types it', () => {
    expect(readCode(' 6281234567890 ')).toBe('6281234567890');
    expect(readCode('٦٢٨١')).toBe('6281');
    expect(readCode('sh-58')).toBe('SH-58');
    expect(readCode('   ')).toBeNull();
  });

  it('tell a barcode that was looked for from the name of something', () => {
    for (const code of ['6281234567890', ' ٦٢٨١ ', 'sh-058', 'A1000']) expect(seemsCode(code), code).toBe(true);
    for (const name of ['محفظة', 'عطر 100', 'Box 1000', 'No 5', '58', '628 1234', '', '   ']) expect(seemsCode(name), name).toBe(false);
  });
});

describe('names', () => {
  const shemagh = { nameAr: 'شماغ', nameEn: 'Shemagh' }, cloth = { nameAr: 'قماش بالمتر', nameEn: null };

  it('have the size, and the metres of what is sold by the metre', () => {
    expect(sizeName(shemagh, '58')).toEqual({ nameAr: 'شماغ (58)', nameEn: 'Shemagh (58)' });
    expect(sizeName(shemagh, null)).toEqual(shemagh);
    expect(lineName(shemagh, '58', 'piece', 2)).toEqual({ nameAr: 'شماغ (58)', nameEn: 'Shemagh (58)' });
    expect(lineName(cloth, null, 'metre', 350)).toEqual({ nameAr: 'قماش بالمتر (3.5 م)', nameEn: null });
    expect(lineName({ nameAr: 'قماش', nameEn: 'Cloth' }, 'أبيض', 'metre', 300)).toEqual({ nameAr: 'قماش (أبيض، 3 م)', nameEn: 'Cloth (أبيض, 3 m)' });
  });
});

describe('what a shelf says', () => {
  const state = (has: number, min: number | null = null, known = true) => shelfState({ has, known, min });

  it('says nothing is known until somebody counted, whatever was sold', () => {
    expect(state(0, 5, false)).toBe('unknown');
    expect(state(-3, 5, false)).toBe('unknown');
    expect(state(-3, 5)).toBe('under');
    expect(state(0)).toBe('none');
    expect(state(4, 5)).toBe('low');
    expect(state(5, 5)).toBe('enough');
    expect(state(1)).toBe('enough');
  });

  it('gives an item the state of the size that says the most', () => {
    expect(loudest(['enough', 'low', 'none'])).toBe('none');
    expect(loudest(['enough', 'unknown'])).toBe('unknown');
    expect(loudest(['enough', 'under', 'none'])).toBe('under');
    expect(loudest([])).toBe('unknown');
  });

  it('says whether all of it ran out, one of its sizes, or only a branch', () => {
    const size = (has: number, state: Parameters<typeof outOf>[0][number]['state'] = has ? 'enough' : 'none', known = true) => ({ has, known, state });
    expect(outOf([size(0)])).toBeNull();
    expect(outOf([size(0), size(0)])).toBeNull();
    expect(outOf([size(4), size(0)])).toBe('size');
    // Four of it are left, in the other branch.
    expect(outOf([size(4, 'none')])).toBe('branch');
    expect(outOf([size(6), size(4, 'none')])).toBe('branch');
    // Something else is said first, or nothing ran out.
    expect(outOf([size(4), size(0), size(-2, 'under')])).toBeNull();
    expect(outOf([size(4), size(2, 'low')])).toBeNull();
    expect(outOf([size(0, 'unknown', false), size(3)])).toBeNull();
  });

  it('adds the branches up, and says what the showroom that needs it most says', () => {
    const shelf = (has: number, known = true, showroom = true) => ({ showroom, has, known });
    expect(overBranches([shelf(12), shelf(2)], 5)).toEqual({ has: 14, known: true, state: 'low', low: true });
    // A showroom where nobody counted says nothing about the others, nor adds what it sold.
    expect(overBranches([shelf(12), shelf(-3, false)], 5)).toEqual({ has: 12, known: true, state: 'enough', low: false });
    expect(overBranches([shelf(0, false), shelf(-3, false)], 5)).toEqual({ has: 0, known: false, state: 'unknown', low: false });
    expect(overBranches([], 5)).toEqual({ has: 0, known: false, state: 'unknown', low: false });
    // A workshop sells nothing: it needs no more, and what is missing there is still asked about.
    expect(overBranches([shelf(8), shelf(0, true, false)], 5)).toEqual({ has: 8, known: true, state: 'enough', low: false });
    expect(overBranches([shelf(8), shelf(-1, true, false)], 5)).toEqual({ has: 7, known: true, state: 'under', low: false });
  });

  it('asks for more only of what the shop said it wants to have', () => {
    expect(runsLow('low', 5)).toBe(true);
    expect(runsLow('none', 5)).toBe(true);
    expect(runsLow('none', null)).toBe(false);
    expect(runsLow('unknown', 5)).toBe(false);
    expect(runsLow('enough', 5)).toBe(false);
  });
});
