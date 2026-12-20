import 'server-only';
import { archiveFileName } from '@/domain/invoice';
import { canOpen } from '@/domain/roles';
import { invoiceDocument, type InvoiceDocumentData } from '../invoices';
import { PrinterBusy, renderPdf, type PrintLane } from '../pdf';
import { linkDocument } from '../receipts';
import { getViewer } from '../viewer';
import { taxDocument } from './tax-documents';

const nothing = () => new Response(null, { status: 404, headers: { 'Cache-Control': 'no-store' } });

function decoded(segment: string): string {
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment;
  }
}

/** The document as a PDF, named as ZATCA names an archived invoice (src/domain/invoice.ts). */
async function pdfResponse(doc: InvoiceDocumentData, failed: string, lane: PrintLane): Promise<Response> {
  const file = archiveFileName(doc.seller.vatNumber, doc.issuedAt, doc.number, 'pdf');
  try {
    const { source, paper } = await taxDocument(doc);
    const pdf = await renderPdf(source, paper, lane);
    return new Response(new Uint8Array(pdf), {
      headers: { 'Content-Type': 'application/pdf', 'Content-Disposition': `inline; filename="${file}"`, 'Cache-Control': 'private, no-store' },
    });
  } catch (error) {
    if (error instanceof PrinterBusy) console.warn(`Printing ${file}: the printer is busy`);
    else console.error(`Printing ${file} failed`, error);
    return new Response(null, { status: 303, headers: { Location: failed, 'Cache-Control': 'no-store' } });
  }
}

/** GET /invoices/{INV-12 or CN-3}: for everyone who opens orders, as the order page links it. */
export async function invoicePdfResponse(segment: string): Promise<Response> {
  const viewer = await getViewer();
  if (!viewer || !canOpen(viewer.role, 'orders')) return nothing();
  const doc = await invoiceDocument(viewer, decoded(segment));
  if (!doc) return nothing();
  return pdfResponse(doc, `/orders/${doc.order.number}?tab=payments&print=failed`, 'shop');
}

/** GET /r/{token}/{INV-12 or CN-3}: the customer's own documents, while the link is open. */
export async function linkPdfResponse(token: string, segment: string): Promise<Response> {
  const doc = await linkDocument(token, decoded(segment));
  if (!doc) return nothing();
  return pdfResponse(doc, `/r/${token}?print=failed`, 'link');
}
