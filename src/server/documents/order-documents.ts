import 'server-only';
import { getLocale, getTranslations } from 'next-intl/server';
import { orderNumber } from '@/domain/order';
import { localName } from '@/i18n/text';
import { invoiceDocument } from '../invoices';
import { approvedPictures, getOrder, type OrderView } from '../orders';
import { PrinterBusy, renderPdf, type Paper } from '../pdf';
import { measurementUnit } from '../preferences';
import { getViewer, type Viewer } from '../viewer';
import { canPrint, type OrderDocument } from './access';
import { orderTagDocument, TAG_WIDTH_MM } from './order-tag';
import type { DocumentContext } from './page';
import { receiptDocument, ROLL_WIDTH_MM } from './tax-documents';
import { workshopSheetDocument } from './workshop-sheet';

const nothing = () => new Response(null, { status: 404, headers: { 'Cache-Control': 'no-store' } });

function decoded(segment: string): string {
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment;
  }
}

/**
 * GET /orders/{number}/tag, /sheet and /receipt: the PDF, opened in the browser to print. Not
 * for a cancelled order; what was sold at the counter has a receipt alone. If the browser that prints fails, the order page says so.
 */
export async function orderDocumentResponse(document: OrderDocument, segment: string): Promise<Response> {
  const viewer = await getViewer();
  if (!viewer || !canPrint(viewer.role, document)) return nothing();
  const order = await getOrder(viewer, decoded(segment));
  if (!order || order.cancelledAt || (order.sale && document !== 'receipt')) return nothing();

  const [locale, t, tc, ts, tcu, unit] = await Promise.all([
    getLocale(),
    getTranslations('orders'),
    getTranslations('catalog'),
    getTranslations('studio'),
    getTranslations('customers'),
    measurementUnit(),
  ]);
  const ctx: DocumentContext = {
    locale,
    now: new Date(),
    shop: { nameAr: viewer.shopNameAr, nameEn: viewer.shopNameEn, isDemo: viewer.isDemo },
    printedBy: localName(locale, viewer.nameAr, viewer.nameEn),
    unit,
    t,
    tc,
    ts,
    tcu,
  };
  const file = `${orderNumber(order.number)}-${document}.pdf`;
  try {
    const { source, paper } = await made(document, order, ctx, viewer);
    const pdf = await renderPdf(source, paper);
    return new Response(new Uint8Array(pdf), {
      headers: { 'Content-Type': 'application/pdf', 'Content-Disposition': `inline; filename="${file}"`, 'Cache-Control': 'private, no-store' },
    });
  } catch (error) {
    if (error instanceof PrinterBusy) console.warn(`Printing ${file}: the printer is busy`);
    else console.error(`Printing ${file} failed`, error);
    return new Response(null, { status: 303, headers: { Location: `/orders/${order.number}?print=failed`, 'Cache-Control': 'no-store' } });
  }
}

async function made(document: OrderDocument, order: OrderView, ctx: DocumentContext, viewer: Viewer): Promise<{ source: string; paper: Paper }> {
  if (document === 'tag') return { source: await orderTagDocument(order, ctx), paper: { kind: 'roll', widthMm: TAG_WIDTH_MM } };
  if (document === 'sheet') return { source: await workshopSheetDocument(order, await approvedPictures(viewer, order.items), ctx), paper: { kind: 'a4' } };
  const open = order.invoices.find((i) => i.type === 'invoice' && !i.creditedBy);
  const invoice = open ? await invoiceDocument(viewer, open.number) : null;
  return { source: await receiptDocument(order, ctx.shop, invoice), paper: { kind: 'roll', widthMm: ROLL_WIDTH_MM } };
}
