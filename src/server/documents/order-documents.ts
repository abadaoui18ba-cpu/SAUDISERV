import 'server-only';
import { getLocale, getTranslations } from 'next-intl/server';
import { orderNumber } from '@/domain/order';
import { localName } from '@/i18n/text';
import { approvedPictures, getOrder } from '../orders';
import { renderPdf } from '../pdf';
import { measurementUnit } from '../preferences';
import { getViewer } from '../viewer';
import { canPrint, type OrderDocument } from './access';
import { orderTagDocument, TAG_WIDTH_MM } from './order-tag';
import type { DocumentContext } from './page';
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
 * GET /orders/{number}/tag and /orders/{number}/sheet: the PDF, opened in the browser to print.
 * Not for a cancelled order. If the browser that prints fails, the order page says so.
 */
export async function orderDocumentResponse(document: OrderDocument, segment: string): Promise<Response> {
  const viewer = await getViewer();
  if (!viewer || !canPrint(viewer.role, document)) return nothing();
  const order = await getOrder(viewer, decoded(segment));
  if (!order || order.cancelledAt) return nothing();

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
    shop: { nameAr: viewer.shopNameAr, nameEn: viewer.shopNameEn },
    printedBy: localName(locale, viewer.nameAr, viewer.nameEn),
    unit,
    t,
    tc,
    ts,
    tcu,
  };
  const file = `${orderNumber(order.number)}-${document}.pdf`;
  try {
    const source =
      document === 'tag' ? await orderTagDocument(order, ctx) : await workshopSheetDocument(order, await approvedPictures(viewer, order.items), ctx);
    const pdf = await renderPdf(source, document === 'tag' ? { kind: 'roll', widthMm: TAG_WIDTH_MM } : { kind: 'a4' });
    return new Response(new Uint8Array(pdf), {
      headers: { 'Content-Type': 'application/pdf', 'Content-Disposition': `inline; filename="${file}"`, 'Cache-Control': 'private, no-store' },
    });
  } catch (error) {
    console.error(`Printing ${file} failed`, error);
    return new Response(null, { status: 303, headers: { Location: `/orders/${order.number}?print=failed`, 'Cache-Control': 'no-store' } });
  }
}
