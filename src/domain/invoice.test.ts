import { describe, expect, it } from 'vitest';
import {
  archiveFileName,
  invoiceAmounts,
  invoiceGaps,
  invoiceKind,
  invoiceNumber,
  owesInvoice,
  parseInvoiceNumber,
  qrTimestamp,
  readZatcaQr,
  riyadhStamp,
  sar,
  zatcaQr,
  type InvoiceLineInput,
} from './invoice';

const SAR = (riyals: number) => riyals * 100;
const line = (unitPrice: number, quantity = 1, extra: Partial<InvoiceLineInput> = {}): InvoiceLineInput => ({
  nameAr: 'ثوب',
  nameEn: 'Thobe',
  design: null,
  rush: false,
  quantity,
  unitPrice,
  total: unitPrice * quantity,
  ...extra,
});

describe('which orders owe a tax invoice (decision 351)', () => {
  const takenAt = new Date('2026-11-10T09:00:00Z');
  const order = { total: SAR(280), cancelled: false, takenAt };
  const shop = { vat: 'registered' as const, invoicesFrom: null };

  it('every order that charges something, unless it was cancelled', () => {
    expect(owesInvoice(order, shop)).toBe(true);
    expect(owesInvoice({ ...order, cancelled: true }, shop)).toBe(false);
    expect(owesInvoice({ ...order, total: 0 }, shop)).toBe(false);
  });

  it('while the shop hasn’t said that it isn’t registered for VAT', () => {
    expect(owesInvoice(order, { ...shop, vat: 'unsaid' })).toBe(true);
    expect(owesInvoice(order, { ...shop, vat: 'notRegistered' })).toBe(false);
  });

  it('and from the moment the shop’s invoices start', () => {
    expect(owesInvoice(order, { ...shop, invoicesFrom: takenAt })).toBe(true);
    expect(owesInvoice(order, { ...shop, invoicesFrom: new Date(takenAt.getTime() + 1) })).toBe(false);
  });
});

describe('invoice numbers', () => {
  it('run per type: INV for invoices, CN for credit notes', () => {
    expect(invoiceNumber('invoice', 12)).toBe('INV-12');
    expect(invoiceNumber('credit_note', 3)).toBe('CN-3');
  });

  it('are read back as typed or linked', () => {
    expect(parseInvoiceNumber('INV-12')).toEqual({ type: 'invoice', number: 12 });
    expect(parseInvoiceNumber(' inv12 ')).toEqual({ type: 'invoice', number: 12 });
    expect(parseInvoiceNumber('CN-٣')).toEqual({ type: 'credit_note', number: 3 });
    expect(parseInvoiceNumber('INV-0')).toBeNull();
    expect(parseInvoiceNumber('A-1049')).toBeNull();
    expect(parseInvoiceNumber('INV-')).toBeNull();
  });
});

describe('the kind of invoice', () => {
  it('is simplified for individuals and a tax invoice for company accounts (rule 10)', () => {
    expect(invoiceKind(false)).toBe('simplified');
    expect(invoiceKind(true)).toBe('standard');
  });
});

describe('what an invoice needs', () => {
  const ready = { vatNumber: '300000000000003', address: 'Olaya Street, Riyadh', company: false, buyerAddress: null };

  it('is nothing more once the shop has its VAT number and the showroom its address', () => {
    expect(invoiceGaps(ready)).toEqual([]);
  });

  it('names what is missing', () => {
    expect(invoiceGaps({ ...ready, vatNumber: null, address: '  ' })).toEqual(['vatNumber', 'address']);
  });

  it('includes a company’s address, which a tax invoice carries', () => {
    expect(invoiceGaps({ ...ready, company: true })).toEqual(['buyerAddress']);
    expect(invoiceGaps({ ...ready, company: true, buyerAddress: 'King Fahd Road, Riyadh' })).toEqual([]);
  });
});

describe('the amounts', () => {
  it('take the VAT out of a total that includes it: total × 15 / 115 (rule 10)', () => {
    const a = invoiceAmounts([line(SAR(115))]);
    expect(a).toMatchObject({ total: SAR(115), vat: SAR(15), net: SAR(100) });
    expect(a.lines[0]).toMatchObject({ unitNet: SAR(100), vat: SAR(15), net: SAR(100), total: SAR(115) });
  });

  it('round the VAT to the halala', () => {
    const a = invoiceAmounts([line(SAR(450))]);
    expect(a.vat).toBe(5870);
    expect(a.net).toBe(SAR(450) - 5870);
  });

  it('share the VAT over the lines so that they add up to it', () => {
    const lines = [line(SAR(450), 3), line(SAR(95)), line(SAR(35), 2)];
    const a = invoiceAmounts(lines);
    expect(a.total).toBe(SAR(450 * 3 + 95 + 70));
    expect(a.vat).toBe(Math.round((a.total * 15) / 115));
    expect(a.lines.reduce((sum, l) => sum + l.vat, 0)).toBe(a.vat);
    expect(a.lines.reduce((sum, l) => sum + l.net, 0)).toBe(a.net);
    for (const l of a.lines) expect(Math.abs(l.vat - (l.total * 15) / 115)).toBeLessThan(1);
  });

  it('give the odd halala to the line with the largest remainder', () => {
    // 1 SAR and 1 SAR: 2 SAR carries 26 halalas of VAT, 13.04 each: 13 + 13.
    expect(invoiceAmounts([line(100), line(100)]).lines.map((l) => l.vat)).toEqual([13, 13]);
    // 1.01 + 1.00 + 1.00: 3.01 SAR carries 39 halalas.
    const a = invoiceAmounts([line(101), line(100), line(100)]);
    expect(a.vat).toBe(39);
    expect(a.lines.map((l) => l.vat)).toEqual([13, 13, 13]);
  });

  it('are nothing for a line that costs nothing', () => {
    const a = invoiceAmounts([line(0), line(SAR(115))]);
    expect(a.lines.map((l) => l.vat)).toEqual([0, SAR(15)]);
  });

  it('stay whole for large orders', () => {
    const a = invoiceAmounts([line(SAR(99_999), 500)]);
    expect(a.total).toBe(SAR(99_999) * 500);
    expect(a.vat + a.net).toBe(a.total);
    expect(Number.isInteger(a.lines[0]!.vat)).toBe(true);
  });
});

describe('the QR code', () => {
  it('encodes tags 1 to 5 as ZATCA’s example shows', () => {
    const text = zatcaQr({ sellerName: 'Bobs Records', vatNumber: '310122393500003', issuedAt: new Date('2022-04-25T15:30:00Z'), total: SAR(1000), vat: SAR(150) });
    expect(text).toBe('AQxCb2JzIFJlY29yZHMCDzMxMDEyMjM5MzUwMDAwMwMUMjAyMi0wNC0yNVQxNTozMDowMFoEBzEwMDAuMDAFBjE1MC4wMA==');
  });

  it('measures an Arabic name in bytes', () => {
    const text = zatcaQr({ sellerName: 'مؤسسة النور للخياطة', vatNumber: '300000000000003', issuedAt: new Date('2026-12-20T07:30:00.250Z'), total: SAR(115), vat: SAR(15) });
    expect(text).toBe('ASTZhdik2LPYs9ipINin2YTZhtmI2LEg2YTZhNiu2YrYp9i32KkCDzMwMDAwMDAwMDAwMDAwMwMUMjAyNi0xMi0yMFQwNzozMDowMFoEBjExNS4wMAUFMTUuMDA=');
    const tags = readZatcaQr(text);
    expect(tags && [...tags.entries()]).toEqual([
      [1, 'مؤسسة النور للخياطة'],
      [2, '300000000000003'],
      [3, '2026-12-20T07:30:00Z'],
      [4, '115.00'],
      [5, '15.00'],
    ]);
  });

  it('cuts a value too long for one byte of length at a whole character', () => {
    const tags = readZatcaQr(zatcaQr({ sellerName: 'خ'.repeat(200), vatNumber: '300000000000003', issuedAt: new Date(0), total: 0, vat: 0 }));
    expect(tags?.get(1)).toBe('خ'.repeat(127));
  });

  it('is not read from anything else', () => {
    expect(readZatcaQr('not base64!')).toBeNull();
    expect(readZatcaQr(btoa('\u0001\u0009abc'))).toBeNull();
  });

  it('writes amounts in riyals with two decimals and the time to the second in UTC', () => {
    expect(sar(115000)).toBe('1150.00');
    expect(sar(5)).toBe('0.05');
    expect(sar(-1234)).toBe('-12.34');
    expect(qrTimestamp(new Date('2026-12-20T07:30:05.999Z'))).toBe('2026-12-20T07:30:05Z');
  });
});

describe('archive files', () => {
  it('are named by VAT number, Riyadh date and time, and number (XML standard section 14)', () => {
    const at = new Date('2026-12-20T21:05:09Z');
    expect(riyadhStamp(at)).toEqual({ date: '2026-12-21', time: '00:05:09' });
    expect(archiveFileName('300000000000003', at, 'INV-12', 'pdf')).toBe('300000000000003_20261221T000509_INV-12.pdf');
    expect(archiveFileName('300000000000003', at, 'CN/3', 'pdf')).toBe('300000000000003_20261221T000509_CN-3.pdf');
  });
});
