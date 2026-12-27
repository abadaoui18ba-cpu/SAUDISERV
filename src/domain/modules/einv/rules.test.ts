import { describe, expect, it } from 'vitest';
import { mayHandOver, readAnswer, unitGaps } from './rules';
import { FIRST_PREVIOUS_HASH, hashedText, invoiceXml, type XmlDocument } from './xml';

const passed = { validationResults: { warningMessages: [], errorMessages: [], status: 'PASS' } };
const refused = { validationResults: { warningMessages: [], errorMessages: [{ code: 'BR-KSA-08', message: 'Seller number' }], status: 'ERROR' } };

it('connects a shop with a VAT number of its own and a registration number, and says so of a VAT group', () => {
  expect(unitGaps({ vatNumber: '310122393500003', crNumber: '1010010000' })).toEqual([]);
  expect(unitGaps({ vatNumber: null, crNumber: '123' })).toEqual(['vatNumber', 'crNumber']);
  expect(unitGaps({ vatNumber: '310122393510003', crNumber: '1010010000' })).toEqual(['vatGroup']);
});

describe('what ZATCA answers', () => {
  it('about a tax invoice: cleared only with the document it stamped', () => {
    expect(readAnswer('clearance', 200, { ...passed, clearanceStatus: 'CLEARED', clearedInvoice: 'PD94bWw' })).toEqual({ outcome: 'accepted', warnings: [] });
    expect(readAnswer('clearance', 200, { ...passed, clearanceStatus: 'CLEARED' })).toMatchObject({ outcome: 'refused' });
    expect(readAnswer('clearance', 400, { ...refused, clearanceStatus: 'NOT_CLEARED' })).toEqual({ outcome: 'refused', errors: [{ code: 'BR-KSA-08', message: 'Seller number' }], warnings: [] });
  });

  it('about a simplified one: reported, also when it has it already', () => {
    expect(readAnswer('reporting', 202, { ...passed, reportingStatus: 'REPORTED' })).toEqual({ outcome: 'accepted', warnings: [] });
    expect(readAnswer('reporting', 409, {})).toEqual({ outcome: 'accepted', warnings: [] });
    expect(readAnswer('reporting', 400, { ...refused, reportingStatus: 'NOT_REPORTED' })).toMatchObject({ outcome: 'refused', errors: [{ code: 'BR-KSA-08' }] });
  });

  it.each([
    [0, 'OFFLINE'],
    [401, 'CREDENTIALS'],
    [303, 'BUSY'],
    [429, 'BUSY'],
    [503, 'BUSY'],
  ] as const)('nothing about the document with %i: it is sent again', (status, code) => {
    for (const call of ['clearance', 'reporting', 'compliance'] as const) expect(readAnswer(call, status, null)).toEqual({ outcome: 'again', code });
  });
});

it('a company gets its invoice once ZATCA has it, a person at once', () => {
  expect((['held', 'waiting', 'refused', 'cleared', 'reported'] as const).map((s) => mayHandOver('standard', s))).toEqual([false, false, false, true, true]);
  expect(mayHandOver('simplified', 'waiting')).toBe(true);
});

describe('the document', () => {
  const address = { building: '7421', street: 'طريق العليا', district: 'العليا', city: 'الرياض', postalCode: '12213' };
  const document = (crNumber: string): XmlDocument => ({
    number: 'CN-3',
    uuid: '8e6000cf-1a98-4174-b3e7-b5d5954bc10d',
    date: '2027-02-02',
    time: '14:05:09',
    supplied: '2027-01-20',
    code: '381',
    kind: 'standard',
    counter: 1,
    previousHash: FIRST_PREVIOUS_HASH,
    seller: { name: 'مؤسسة النور', vatNumber: '300000000000003', crNumber, address },
    buyer: { name: 'شركة النخيل', vatNumber: null, crNumber, address },
    original: { number: 'INV-12', reason: 'ألغى العميل' },
    lines: [{ nameAr: 'ثوب', quantity: 1, net: 10000 }],
    net: 10000,
    vat: 1500,
    total: 11500,
  });

  it('labels a unified number, which starts with 7, as ZATCA does, and any other as a commercial registration', () => {
    const labels = (crNumber: string) => [...hashedText(invoiceXml(document(crNumber))).matchAll(/schemeID="(\w+)">(\d+)</g)].map((m) => [m[1], m[2]]);
    expect(labels('1010000000')).toEqual([['CRN', '1010000000'], ['CRN', '1010000000']]);
    expect(labels('7010012345')).toEqual([['700', '7010012345'], ['700', '7010012345']]);
  });

  it('has the day of the supply beside its own date', () => {
    const text = hashedText(invoiceXml(document('1010000000')));
    expect(text).toContain('<cbc:IssueDate>2027-02-02</cbc:IssueDate>');
    expect(text).toContain('<cbc:ActualDeliveryDate>2027-01-20</cbc:ActualDeliveryDate>');
  });
});
