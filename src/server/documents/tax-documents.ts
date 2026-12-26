import 'server-only';
import { riyadhStamp, sar, type InvoiceLine } from '@/domain/invoice';
import type { Discount } from '@/domain/offer';
import { orderNumber, VAT_PERCENT } from '@/domain/order';
import { formatDay } from '@/i18n/format';
import { documentTexts } from '../i18n';
import type { InvoiceDocumentData } from '../invoices';
import type { OrderView } from '../orders';
import type { Paper } from '../pdf';
import { qrDataUrl } from '../qr';
import { html, type Html } from './html';
import { documentPage } from './page';

/**
 * The tax documents (rule 10; ZATCA's generation phase): the simplified tax invoice on the
 * receipt printer's 80 mm roll, the tax invoice of a company account on A4, their credit notes,
 * and the order's receipt. Arabic first with English beside it, whatever the screen's language:
 * an invoice must be in Arabic, and may carry another language too (VAT Implementing Regulations,
 * article 53; E-Invoicing Detailed Guidelines 5.7). Amounts in riyals with halalas, digits Latin.
 */

export const ROLL_WIDTH_MM = 80;

type Texts = ReturnType<typeof documentTexts>;
type Key = Parameters<Texts>[0];
type Values = Parameters<Texts>[1];

const AR = documentTexts('ar');
const EN = documentTexts('en');

/** A label in Arabic, with its English under it. */
function bi(key: Key, values?: Values): Html {
  return html`<span class="ar">${AR(key, values)}</span><span class="en" lang="en"><bdi dir="ltr">${EN(key, values)}</bdi></span>`;
}

/** A label on one line: Arabic, then English. */
function biLine(key: Key, values?: Values): Html {
  return html`${AR(key, values)} <span class="en-inline" lang="en"><bdi dir="ltr">${EN(key, values)}</bdi></span>`;
}

const ltr = (text: string) => html`<bdi dir="ltr">${text}</bdi>`;

const ROLL_STYLE = `
@page{margin:0}
body{width:${ROLL_WIDTH_MM}mm;font-size:8.5pt}
.doc{padding:4mm 4mm 6mm;display:flex;flex-direction:column;gap:2.2mm}
.en{display:block;font-size:7pt;line-height:1.25;color:#6b6359}
.en-inline{font-size:7pt;color:#6b6359}
.center{text-align:center}
.shop{font-size:12pt;font-weight:700;line-height:1.25}
.title{text-align:center;border-block:1.5px dashed #16130f;padding-block:1.6mm}
.title .ar{font-size:11pt;font-weight:700}
.title .en{font-size:8pt;color:#16130f}
.pairs{display:flex;flex-direction:column;gap:1mm}
.pair{display:flex;justify-content:space-between;align-items:flex-end;gap:2mm}
.pair .v{font-weight:700;text-align:end;white-space:nowrap}
.pair .v.wrap{white-space:normal;overflow-wrap:anywhere}
table{width:100%;border-collapse:collapse}
th,td{padding:1mm 0;vertical-align:top;text-align:start}
th{font-weight:400;border-bottom:1px solid #16130f}
th+th,td+td{padding-inline-start:1.5mm}
.n{text-align:end;white-space:nowrap;font-variant-numeric:tabular-nums}
tbody tr+tr td{border-top:1px dotted #b9b0a3}
.item .detail{display:block;font-size:7.5pt;color:#6b6359}
.rule{border-top:1.5px dashed #16130f}
.grand{border-top:1.5px solid #16130f;padding-top:1.2mm;font-size:10.5pt}
.note{text-align:center;font-weight:700}
.code{text-align:center;font-size:28pt;font-weight:700;letter-spacing:3mm;line-height:1.1}
.qr{display:block;margin:1mm auto 0;width:30mm;height:30mm}
.demo{border:1.5px solid #16130f;padding:1.2mm 2mm;text-align:center;font-weight:700}
`;

const A4_STYLE = `
@page{size:A4;margin:14mm}
body{font-size:9pt}
.doc{display:flex;flex-direction:column;gap:6mm}
.en{display:block;font-size:7.5pt;line-height:1.25;color:#6b6359}
.en-inline{font-size:7.5pt;color:#6b6359}
.top{display:flex;justify-content:space-between;align-items:flex-start;gap:8mm}
.title .ar{display:block;font-size:20pt;font-weight:700;line-height:1.2}
.title .en{font-size:11pt;color:#16130f}
.pairs{display:flex;flex-direction:column;gap:1.2mm;min-width:75mm}
.parties{display:grid;grid-template-columns:1fr 1fr;gap:5mm}
.party{border:1px solid #d9d2c7;border-radius:3mm;padding:3mm 4mm;display:flex;flex-direction:column;gap:1.2mm}
.party h2{font-size:10pt;margin-bottom:1mm}
.party .name{font-size:11pt;font-weight:700}
.pair{display:flex;justify-content:space-between;align-items:flex-end;gap:3mm}
.pair .v{font-weight:700;text-align:end}
table{width:100%;border-collapse:collapse}
th,td{padding:2mm 1.5mm;vertical-align:top;text-align:start;border-bottom:1px solid #d9d2c7}
th{font-weight:400;background:#f4f1ec}
.n{text-align:end;white-space:nowrap;font-variant-numeric:tabular-nums}
.item .detail{display:block;font-size:8pt;color:#6b6359}
.bottom{display:flex;justify-content:space-between;align-items:flex-start;gap:8mm}
.totals{width:95mm;display:flex;flex-direction:column;gap:1.6mm}
.grand{border-top:1.5px solid #16130f;padding-top:1.6mm;font-size:11pt}
.qr{width:32mm;height:32mm}
.foot{color:#6b6359;font-size:8pt}
.demo{border:1.5px solid #16130f;border-radius:2mm;padding:2mm 3mm;text-align:center;font-weight:700}
`;

/** The document's title: what kind of document it is. */
function titleKey(doc: InvoiceDocumentData): Key {
  if (doc.type === 'credit_note') return doc.kind === 'simplified' ? 'creditSimplified' : 'creditStandard';
  return doc.kind === 'simplified' ? 'simplified' : 'standard';
}

/** A line's name in both languages, its design and whether it was rush work. */
function lineName(line: InvoiceLine): Html {
  const detail = [line.design, line.rush ? `${AR('rush')} · ${EN('rush')}` : null].filter(Boolean).join(' · ');
  return html`<span class="item"><b>${line.nameAr}</b>${line.nameEn ? html`<span class="detail" lang="en"><bdi dir="ltr">${line.nameEn}</bdi></span>` : null}${detail ? html`<span class="detail">${detail}</span>` : null}${line.discount ? discountLine(line.discount) : null}</span>`;
}

/** What an offer took off the line, under its name: the unit price beside it is the one before it. */
function discountLine(d: Discount): Html {
  return html`<span class="detail">${AR('discount')} · ${EN('discount')}: <bdi>${d.nameAr}</bdi>${d.nameEn && d.nameEn !== d.nameAr ? html` · <bdi dir="ltr" lang="en">${d.nameEn}</bdi>` : null} <bdi dir="ltr">−${sar(d.amount)}</bdi></span>`;
}

/** Label and value on one row. */
function pair(label: Html, value: Html | string, wrap = false): Html {
  return html`<div class="pair"><span>${label}</span><span class="v${wrap ? ' wrap' : ''}">${value}</span></div>`;
}

function totals(doc: { net: number; vat: number; total: number }): Html {
  return html`${pair(bi('totalNet'), sar(doc.net))}
${pair(bi('totalVat', { rate: VAT_PERCENT }), sar(doc.vat))}
<div class="grand">${pair(bi('totalGross'), sar(doc.total))}</div>`;
}

/** Number, date and time, and for a credit note the invoice it cancels and why. */
function identity(doc: InvoiceDocumentData): Html {
  const { date, time } = riyadhStamp(doc.issuedAt);
  return html`${pair(bi(doc.type === 'credit_note' ? 'noteNumber' : 'number'), ltr(doc.number))}
${pair(bi('issued'), ltr(date))}
${pair(bi('time'), ltr(time))}
${doc.suppliedAt ? pair(bi('supplied'), ltr(riyadhStamp(doc.suppliedAt).date)) : null}
${doc.credits ? pair(bi('original'), html`${ltr(doc.credits.number)} · ${ltr(riyadhStamp(doc.credits.issuedAt).date)}`) : null}
${doc.reason ? pair(bi('reason'), html`<bdi>${doc.reason}</bdi>`, true) : null}`;
}

/** The seller as the invoice froze it. */
function sellerLines(doc: InvoiceDocumentData): Html {
  const s = doc.seller;
  return html`<p class="shop">${s.nameAr}</p>
${s.nameEn && s.nameEn !== s.nameAr ? html`<p lang="en"><bdi dir="ltr">${s.nameEn}</bdi></p>` : null}
<p>${s.branchAr}${s.branchEn ? html` · <bdi dir="ltr">${s.branchEn}</bdi>` : null}</p>
<p><bdi>${s.address}</bdi></p>
<p>${biLine('vatNumber')}: ${ltr(s.vatNumber)}</p>
${s.crNumber ? html`<p>${biLine('crNumber')}: ${ltr(s.crNumber)}</p>` : null}`;
}

/** The lines on the roll: item, quantity, unit price and total, prices including VAT. */
function rollLines(lines: readonly InvoiceLine[]): Html {
  return html`<table>
<thead><tr><th>${bi('item')}</th><th class="n">${bi('qty')}</th><th class="n">${bi('unitPrice')}</th><th class="n">${bi('lineTotal')}</th></tr></thead>
<tbody>${lines.map((l) => html`<tr><td>${lineName(l)}</td><td class="n">${l.quantity}</td><td class="n">${sar(l.unitPrice)}</td><td class="n">${sar(l.total)}</td></tr>`)}</tbody>
</table>`;
}

/** The demo shop's documents carry invented numbers: they say they are not real invoices. */
function demoMark(demo: boolean): Html | null {
  return demo ? html`<p class="demo">${bi('demo')}</p>` : null;
}

/** A company's invoice that ZATCA hasn't cleared isn't a tax invoice yet: it says so, and has no QR code. */
function unclearedMark(doc: InvoiceDocumentData): Html | null {
  return doc.uncleared ? html`<p class="demo">${bi('uncleared')}</p>` : null;
}

async function qrImage(doc: InvoiceDocumentData): Promise<Html | null> {
  if (doc.uncleared) return null;
  return html`<img class="qr" alt="" src="${await qrDataUrl(doc.qr)}">`;
}

/** A simplified tax invoice or its credit note, on the roll. */
async function rollDocument(doc: InvoiceDocumentData): Promise<string> {
  const body = html`<main class="doc">
${demoMark(doc.demo)}
<header class="center">${sellerLines(doc)}</header>
<p class="title">${bi(titleKey(doc))}</p>
<div class="pairs">${identity(doc)}
${pair(bi('order'), ltr(orderNumber(doc.order.number)))}</div>
<p class="center en-inline">${biLine('currency')}</p>
${rollLines(doc.lines)}
<div class="pairs">${totals(doc)}</div>
<p class="center">${biLine('includesVat')}</p>
${await qrImage(doc)}
</main>`;
  return documentPage({ locale: 'ar', title: doc.number, style: ROLL_STYLE, body });
}

/** A tax invoice for a company account, or its credit note, on A4: every amount line by line. */
async function a4Document(doc: InvoiceDocumentData): Promise<string> {
  const buyer = doc.buyer;
  const body = html`<main class="doc">
${demoMark(doc.demo)}
${unclearedMark(doc)}
<div class="top">
<div>
<h1 class="title">${bi(titleKey(doc))}</h1>
</div>
<div class="pairs">${identity(doc)}
${pair(bi('order'), ltr(orderNumber(doc.order.number)))}</div>
</div>
<div class="parties">
<section class="party"><h2>${biLine('seller')}</h2>${sellerLines(doc)}</section>
<section class="party"><h2>${biLine('buyer')}</h2>${
    buyer
      ? html`<p class="name"><bdi>${buyer.name}</bdi></p>
<p><bdi>${buyer.address}</bdi></p>
${buyer.vatNumber ? html`<p>${biLine('vatNumber')}: ${ltr(buyer.vatNumber)}</p>` : null}
${buyer.poNumber ? html`<p>${biLine('po')}: ${ltr(buyer.poNumber)}</p>` : null}`
      : null
  }</section>
</div>
<p class="en-inline">${biLine('currency')}</p>
<table>
<thead><tr><th>${bi('item')}</th><th class="n">${bi('qty')}</th><th class="n">${bi('unitPriceNet')}</th><th class="n">${bi('net')}</th><th class="n">${bi('vatRate')}</th><th class="n">${bi('vat')}</th><th class="n">${bi('lineTotal')}</th></tr></thead>
<tbody>${doc.lines.map(
    (l) =>
      html`<tr><td>${lineName(l)}</td><td class="n">${l.quantity}</td><td class="n">${sar(l.unitNet)}</td><td class="n">${sar(l.net)}</td><td class="n">${VAT_PERCENT}%</td><td class="n">${sar(l.vat)}</td><td class="n">${sar(l.total)}</td></tr>`,
  )}</tbody>
</table>
<div class="bottom">
${await qrImage(doc)}
<div class="totals">${totals(doc)}
<p>${biLine('includesVat')}</p></div>
</div>
</main>`;
  return documentPage({ locale: 'ar', title: doc.number, style: A4_STYLE, body });
}

/** An invoice or credit note, ready to print: the roll for a simplified one, else A4. */
export async function taxDocument(doc: InvoiceDocumentData): Promise<{ source: string; paper: Paper }> {
  if (doc.kind === 'simplified') return { source: await rollDocument(doc), paper: { kind: 'roll', widthMm: ROLL_WIDTH_MM } };
  return { source: await a4Document(doc), paper: { kind: 'a4' } };
}

/**
 * The order's receipt, on the roll: the customer keeps it and collects the order with it (rule
 * 9, decision 100). With a simplified invoice it is that invoice, with the order beneath it: what
 * was paid, what is left, the day it is ready and the pickup code. A company's tax invoice is its
 * own A4 document, so the receipt only gives its number; an order without an invoice (the shop
 * has no VAT number yet, or nothing is charged) says it is not a tax invoice. What was sold at
 * the counter was paid and taken at once: nothing is left to pay or to collect (decision 491).
 */
export async function receiptDocument(order: OrderView, shop: { nameAr: string; nameEn: string | null; isDemo: boolean }, invoice: InvoiceDocumentData | null): Promise<string> {
  const simplified = invoice && invoice.type === 'invoice' && invoice.kind === 'simplified' ? invoice : null;
  const head = simplified
    ? html`<header class="center">${sellerLines(simplified)}</header>
<p class="title">${bi('simplified')}</p>
<div class="pairs">${identity(simplified)}</div>`
    : html`<header class="center"><p class="shop">${shop.nameAr}</p>
${shop.nameEn && shop.nameEn !== shop.nameAr ? html`<p lang="en"><bdi dir="ltr">${shop.nameEn}</bdi></p>` : null}
<p>${order.branch.nameAr}${order.branch.nameEn ? html` · <bdi dir="ltr">${order.branch.nameEn}</bdi>` : null}</p></header>
<p class="title">${bi('receipt')}</p>
${invoice && !invoice.uncleared ? html`<p class="center">${AR('invoiceRef', { number: invoice.number })} · <bdi dir="ltr" lang="en">${EN('invoiceRef', { number: invoice.number })}</bdi></p>` : html`<p class="center">${biLine('notInvoice')}</p>`}`;

  const lines = simplified
    ? rollLines(simplified.lines)
    : html`<table>
<thead><tr><th>${bi('item')}</th><th class="n">${bi('qty')}</th><th class="n">${bi('unitPrice')}</th><th class="n">${bi('total')}</th></tr></thead>
<tbody>${order.items.map(
        (i) =>
          html`<tr><td><span class="item"><b>${i.garment.nameAr}</b>${i.garment.nameEn ? html`<span class="detail" lang="en"><bdi dir="ltr">${i.garment.nameEn}</bdi></span>` : null}${i.discount ? discountLine(i.discount) : null}</span></td><td class="n">${i.quantity}</td><td class="n">${sar(i.unitPrice)}</td><td class="n">${i.total === 0 ? bi('free') : sar(i.total)}</td></tr>`,
      )}</tbody>
</table>`;
  const sums = invoice ? totals(invoice) : html`<div class="grand">${pair(bi('total'), sar(order.total))}</div>`;
  const forWhom = order.profile.relation === 'self' ? html`<bdi>${order.customer.name}</bdi>` : html`<bdi>${order.profile.name}</bdi> · <bdi>${order.customer.name}</bdi>`;
  const delivered = order.deliveredAt !== null, nameless = !!order.sale && order.customer.walkIn;

  const body = html`<main class="doc">
${demoMark(shop.isDemo)}
${head}
<p class="center en-inline">${biLine('currency')}</p>
${lines}
<div class="pairs">${sums}</div>
${invoice ? html`<p class="center">${biLine('includesVat')}</p>` : null}
<div class="rule"></div>
<div class="pairs">
${pair(bi(order.sale ? 'sale' : 'order'), ltr(orderNumber(order.number)))}
${nameless ? null : pair(bi('customer'), forWhom, true)}
${delivered ? null : pair(bi('promised'), html`${formatDay(order.promisedOn, 'ar', true)}<span class="en" lang="en"><bdi dir="ltr">${formatDay(order.promisedOn, 'en', true)}</bdi></span>`, true)}
${pair(bi('paid'), sar(order.paid))}
${order.sale && order.balance <= 0 ? null : pair(bi('balance'), sar(Math.max(0, order.balance)))}
</div>
${
  delivered
    ? null
    : html`<div class="rule"></div>
<p class="center">${biLine('pickupCode')}</p>
<p class="code num"><bdi dir="ltr">${order.pickupCode}</bdi></p>
<p class="note">${AR('keep')}<span class="en" lang="en"><bdi dir="ltr">${EN('keep')}</bdi></span></p>`
}
${simplified ? await qrImage(simplified) : null}
<p class="center">${biLine('thanks')}</p>
</main>`;
  return documentPage({ locale: 'ar', title: `${orderNumber(order.number)} · ${AR('receipt')}`, style: ROLL_STYLE, body });
}
