import { describe, expect, it } from 'vitest';
import { invoiceAmounts, zatcaQr } from '@/domain/invoice';
import type { InvoiceDocumentData } from '../invoices';
import type { OrderView } from '../orders';
import { qrDataUrl } from '../qr';
import { receiptDocument, taxDocument } from './tax-documents';

const issuedAt = new Date('2026-12-20T11:05:09Z');
const amounts = invoiceAmounts([{ nameAr: 'ثوب', nameEn: 'Thobe', design: 'D-214', rush: false, quantity: 1, unitPrice: 28_000, total: 28_000 }]);

function invoice(over: Partial<InvoiceDocumentData> = {}): InvoiceDocumentData {
  const doc: InvoiceDocumentData = {
    id: 'a1b2',
    type: 'invoice',
    kind: 'simplified',
    number: 'INV-12',
    issuedAt,
    seller: { nameAr: 'محل الاختبار', nameEn: 'Test Shop', vatNumber: '300000000000003', crNumber: '1010000000', address: 'حي العليا، الرياض', branchAr: 'العليا', branchEn: 'Olaya' },
    buyer: null,
    ...amounts,
    qr: '',
    reason: null,
    credits: null,
    order: { id: 'o1', number: 1049 },
    suppliedAt: null,
    uncleared: false,
    demo: false,
    ...over,
  };
  return { ...doc, qr: doc.qr || zatcaQr({ sellerName: doc.seller.nameAr, vatNumber: doc.seller.vatNumber, issuedAt: doc.issuedAt, total: doc.total, vat: doc.vat }) };
}

/** The QR picture's address in a document, as the qr class marks it. */
function qrSource(source: string): string | null {
  return /<img class="qr" alt="" src="([^"]+)">/.exec(source)?.[1] ?? null;
}

describe('tax documents', () => {
  it('prints a simplified invoice on the roll, with the QR code of its own fields', async () => {
    const doc = invoice();
    const { source, paper } = await taxDocument(doc);
    expect(paper).toEqual({ kind: 'roll', widthMm: 80 });
    expect(qrSource(source)).toBe(await qrDataUrl(doc.qr));
    expect(Buffer.from(qrSource(source)!.split(',')[1]!, 'base64').toString()).toContain('<svg');
    expect(source).toContain('فاتورة ضريبية مبسطة');
    expect(source).toContain('Simplified Tax Invoice');
    expect(source).toContain('300000000000003');
    expect(source).toContain('243.48');
    expect(source).toContain('36.52');
    expect(source).toContain('280.00');
    expect(source).toContain('2026-12-20');
    expect(source).toContain('14:05:09');
    expect(source).not.toContain('class="demo"');
  });

  it('prints a company’s tax invoice on A4 with the buyer, every value escaped', async () => {
    const doc = invoice({ kind: 'standard', buyer: { name: 'مدارس <الروابي>', vatNumber: '311111111111113', address: 'حي الملقا، الرياض', poNumber: 'PO-7' } });
    const { source, paper } = await taxDocument(doc);
    expect(paper).toEqual({ kind: 'a4' });
    expect(qrSource(source)).toBe(await qrDataUrl(doc.qr));
    expect(source).toContain('مدارس &lt;الروابي&gt;');
    expect(source).not.toContain('<الروابي>');
    expect(source).toContain('311111111111113');
    expect(source).toContain('PO-7');
  });

  it('prints a credit note with the invoice it cancels and why', async () => {
    const doc = invoice({ type: 'credit_note', number: 'CN-3', reason: 'ألغى العميل الطلب', credits: { number: 'INV-12', issuedAt } });
    const { source } = await taxDocument(doc);
    expect(source).toContain('إشعار دائن');
    expect(source).toContain('INV-12');
    expect(source).toContain('ألغى العميل الطلب');
    expect(qrSource(source)).toBe(await qrDataUrl(doc.qr));
  });

  it('marks the demo shop’s documents as invented, in both languages', async () => {
    const { source } = await taxDocument(invoice({ demo: true }));
    expect(source).toContain('<p class="demo">');
    expect(source).toContain('محل تجريبي: بيانات مخترعة، وليست فاتورة ضريبية حقيقية');
    expect(source).toContain('Demo shop: invented data, not a real tax invoice');
  });

  describe('the order’s receipt', () => {
    const order = {
      number: 1049,
      branch: { nameAr: 'العليا', nameEn: 'Olaya' },
      items: [{ garment: { nameAr: 'ثوب', nameEn: 'Thobe' }, quantity: 1, unitPrice: 28_000, total: 28_000 }],
      total: 28_000,
      paid: 14_000,
      balance: 14_000,
      profile: { relation: 'self', name: 'خالد' },
      customer: { name: 'خالد' },
      deliveredAt: null,
      promisedOn: '2026-12-27',
      pickupCode: '4821',
    } as unknown as OrderView;
    const shop = { nameAr: 'محل الاختبار', nameEn: 'Test Shop', isDemo: false };

    it('is the simplified invoice with the order beneath it: the pickup code and its QR code', async () => {
      const doc = invoice();
      const source = await receiptDocument(order, shop, doc);
      expect(qrSource(source)).toBe(await qrDataUrl(doc.qr));
      expect(source).toContain('INV-12');
      expect(source).toContain('4821');
      expect(source).toContain('140.00');
    });

    it('without an invoice says it is not a tax invoice, and has no QR code', async () => {
      const source = await receiptDocument(order, shop, null);
      expect(qrSource(source)).toBeNull();
      expect(source).toContain('ليس فاتورة ضريبية');
      expect(source).toContain('4821');
    });

    it('for a company names its A4 tax invoice, without a QR code of its own; once handed over, no pickup code', async () => {
      const source = await receiptDocument({ ...order, deliveredAt: issuedAt }, shop, invoice({ kind: 'standard' }));
      expect(qrSource(source)).toBeNull();
      expect(source).toContain('INV-12');
      expect(source).not.toContain('4821');
    });

    it('of a sale at the counter has neither a day nor a code, nothing left to pay, and no name when nobody gave one', async () => {
      const sale = { ...order, deliveredAt: issuedAt, paid: 28_000, balance: 0, sale: { withOrder: null, insteadOf: null, soldAgain: null }, customer: { name: 'عميل نقدي', walkIn: true } } as unknown as OrderView;
      const source = await receiptDocument(sale, shop, null);
      for (const there of ['رقم البيع', 'المدفوع', '280.00']) expect(source).toContain(there);
      for (const gone of ['عميل نقدي', 'المتبقي', 'رمز الاستلام', 'موعد التسليم', '4821']) expect(source).not.toContain(gone);
      expect(await receiptDocument({ ...sale, customer: { name: 'فهد', walkIn: false } } as unknown as OrderView, shop, null)).toContain('فهد');
    });
  });
});
