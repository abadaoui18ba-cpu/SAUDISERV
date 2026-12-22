import { describe, expect, it } from 'vitest';
import { csvCell, csvText } from './csv';

describe('CSV', () => {
  it('quotes a cell only when it must', () => {
    expect(csvCell('INV-12')).toBe('INV-12');
    expect(csvCell('مدارس الروابي')).toBe('مدارس الروابي');
    expect(csvCell(1150)).toBe('1150');
    expect(csvCell('شركة، فرع الرياض, Ltd')).toBe('"شركة، فرع الرياض, Ltd"');
    expect(csvCell('say "hi"')).toBe('"say ""hi"""');
    expect(csvCell('two\nlines')).toBe('"two\nlines"');
    expect(csvCell(' padded ')).toBe('" padded "');
  });

  it('never lets a text cell run as a formula', () => {
    for (const formula of ['=1+1', '+966500000000', '-2+3', '@SUM(A1)', '\tx', '\rx']) expect(csvCell(formula).replace(/^"/, '').startsWith("'")).toBe(true);
    expect(csvCell('=HYPERLINK("x")')).toBe(`"'=HYPERLINK(""x"")"`);
    // Numbers stay numbers.
    expect(csvCell(-5)).toBe('-5');
    // A credit note's amounts are written as text, and must stay numbers.
    expect(csvCell('-360.00')).toBe('-360.00');
    expect(csvCell('-360.00+1')).toBe("'-360.00+1");
  });

  it('writes a byte order mark and CRLF lines', () => {
    expect(csvText([['النوع', 'الرقم'], ['فاتورة', 'INV-1']])).toBe('\uFEFFالنوع,الرقم\r\nفاتورة,INV-1\r\n');
    expect(csvText([])).toBe('\uFEFF');
  });
});
