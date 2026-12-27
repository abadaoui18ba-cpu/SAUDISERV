import { describe, expect, it } from 'vitest';
import { metresInput, parseLength, parseMetres, parseQuantity, parseRiyals, quantityInput, readLot } from './amounts';

describe('lengths', () => {
  it('are typed in metres, in Arabic or Latin digits, to the centimetre', () => {
    expect(['22.5', '٢٢٫٥', '22,5', ' 22.50 ', '3', '0.05'].map(parseMetres)).toEqual([2250, 2250, 2250, 2250, 300, 5]);
    expect(['', 'x', '-3', '3.255', '3.', '.5', '1e3', '2,400', '3 m'].map(parseMetres)).toEqual(Array(9).fill(null));
  });

  it('can be typed in yards: a yard is 0.9144 m', () => {
    expect(parseLength('25', 'yd')).toBe(2286);
    expect(parseLength('27.5', 'yd')).toBe(2515);
    expect(parseLength('25', 'm')).toBe(2500);
    expect(parseLength('x', 'yd')).toBeNull();
  });

  it('go back into their field as they were typed', () => {
    for (const typed of ['22.5', '3', '0.07', '3.25', '300']) expect(metresInput(parseMetres(typed) ?? 0)).toBe(typed);
  });
});

describe('quantities of a supply', () => {
  it('are kept in thousandths of the unit', () => {
    expect(parseQuantity('0.15', 'metre')).toBe(150);
    expect(parseQuantity('0.04', 'spool')).toBe(40);
    expect(parseQuantity('2400', 'piece')).toBe(2_400_000);
    expect(quantityInput(40)).toBe('0.04');
    expect(quantityInput(2_400_000)).toBe('2400');
  });

  it('are whole for what is counted by the piece, and a comma before three digits is not guessed', () => {
    expect(parseQuantity('2.5', 'piece')).toBeNull();
    expect(parseQuantity('2.0', 'piece')).toBe(2000);
    expect(parseQuantity('2,400', 'metre')).toBeNull();
    expect(parseQuantity('2,4', 'metre')).toBe(2400);
  });
});

describe('a dye lot', () => {
  it('is the same however it is typed', () => {
    expect([readLot(' jp-2611 '), readLot('JP-2611'), readLot('lot  7'), readLot('   ')]).toEqual(['JP-2611', 'JP-2611', 'LOT 7', null]);
  });
});

describe('an amount copied from an invoice', () => {
  it('is read as invoices print it', () => {
    expect([parseRiyals('1,661.18'), parseRiyals('1661.18'), parseRiyals('٦٬٦٢٤٫٠٠'), parseRiyals('٦٦٢٤'), parseRiyals('1 661.18')]).toEqual([166_118, 166_118, 662_400, 662_400, 166_118]);
    expect([parseRiyals('15,50'), parseRiyals('1,661'), parseRiyals('12,345,678.9'), parseRiyals('0.5')]).toEqual([1_550, 166_100, 1_234_567_890, 50]);
  });

  it('isn’t guessed when it can’t be one', () => {
    for (const typed of ['', '1.234', '1,66,1', '12,34.5', '-5', '1.2.3', 'SAR 5', '123456789']) expect(parseRiyals(typed)).toBeNull();
  });
});
