import 'server-only';
import { Zip, ZipPassThrough } from 'fflate';
import { getLocale, getTranslations } from 'next-intl/server';
import { csvText } from '@/domain/csv';
import { archiveFileName, riyadhStamp, sar } from '@/domain/invoice';
import { orderNumber } from '@/domain/order';
import { canOpen } from '@/domain/roles';
import { isMonth, monthDocuments, type InvoiceDocumentData, type Month } from '../invoices';
import { renderPdf } from '../pdf';
import { getViewer, type Viewer } from '../viewer';
import { taxDocument } from './tax-documents';

/**
 * The month's invoices and credit notes for the archive (ZATCA's generation phase asks that
 * documents can be exported): a CSV list, and a ZIP of every document's PDF with the list in it.
 * Each PDF is named VAT number, issue date and time, and number, as ZATCA names exported
 * documents (src/domain/invoice.ts). Only the owner, as everything in Finance.
 */

const nothing = () => new Response(null, { status: 404, headers: { 'Cache-Control': 'no-store' } });

type CsvT = Awaited<ReturnType<typeof getTranslations<'finance.invoices'>>>;

const fileOf = (doc: InvoiceDocumentData) => archiveFileName(doc.seller.vatNumber, doc.issuedAt, doc.number, 'pdf');

function typeOf(doc: InvoiceDocumentData): 'simplified' | 'standard' | 'creditSimplified' | 'creditStandard' {
  if (doc.type === 'credit_note') return doc.kind === 'simplified' ? 'creditSimplified' : 'creditStandard';
  return doc.kind;
}

/**
 * The list, in the owner's language, with a byte order mark so that spreadsheets read Arabic. A
 * credit note's amounts are negative, as in Finance: the columns add up to what is due.
 */
function csvOf(docs: readonly InvoiceDocumentData[], t: CsvT): Uint8Array {
  const columns = ['type', 'number', 'date', 'time', 'order', 'customer', 'buyerVat', 'net', 'vat', 'total', 'original', 'reason', 'file'] as const;
  const rows = docs.map((d) => {
    const { date, time } = riyadhStamp(d.issuedAt);
    const sign = d.type === 'credit_note' ? -1 : 1;
    return [
      t(`types.${typeOf(d)}`),
      d.number,
      date,
      time,
      orderNumber(d.order.number),
      d.buyer?.name ?? '',
      d.buyer?.vatNumber ?? '',
      sar(sign * d.net),
      sar(sign * d.vat),
      sar(sign * d.total),
      d.credits?.number ?? '',
      d.reason ?? '',
      fileOf(d),
    ];
  });
  return new TextEncoder().encode(csvText([columns.map((c) => t(`csvColumns.${c}`)), ...rows]));
}

/** The ZIP, one document at a time as the download asks for more: a busy month never sits in memory. */
function zipStream(docs: readonly InvoiceDocumentData[], csv: Uint8Array, csvName: string): ReadableStream<Uint8Array> {
  let zip: Zip;
  let next = 0;
  let failed = false;
  const add = (name: string, data: Uint8Array) => {
    const file = new ZipPassThrough(name);
    zip.add(file);
    file.push(data, true);
  };
  return new ReadableStream<Uint8Array>({
    start(controller) {
      zip = new Zip((error, chunk, final) => {
        if (failed) return;
        if (error) {
          failed = true;
          controller.error(error);
          return;
        }
        controller.enqueue(chunk);
        if (final) controller.close();
      });
      add(csvName, csv);
    },
    async pull(controller) {
      const doc = docs[next++];
      if (!doc) {
        zip.end();
        return;
      }
      try {
        const { source, paper } = await taxDocument(doc);
        add(fileOf(doc), await renderPdf(source, paper));
      } catch (error) {
        console.error(`Exporting ${doc.number} failed`, error);
        failed = true;
        controller.error(error);
      }
    },
  });
}

/** GET /finance/export?month=2026-12&format=csv|zip */
export async function invoiceExportResponse(url: URL): Promise<Response> {
  const viewer: Viewer | null = await getViewer();
  if (!viewer || !canOpen(viewer.role, 'finance')) return nothing();
  const month = url.searchParams.get('month') ?? '';
  const format = url.searchParams.get('format');
  if (!isMonth(month) || (format !== 'csv' && format !== 'zip')) return nothing();

  const [docs, t] = await Promise.all([monthDocuments(viewer, month as Month), getLocale().then((locale) => getTranslations({ locale, namespace: 'finance.invoices' }))]);
  const vat = docs[0]?.seller.vatNumber ?? 'invoices';
  const csvName = `${vat}_${month}.csv`;
  const csv = csvOf(docs, t);
  if (format === 'csv') {
    return new Response(new Uint8Array(csv), {
      headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="${csvName}"`, 'Cache-Control': 'private, no-store' },
    });
  }
  return new Response(zipStream(docs, csv, csvName), {
    headers: { 'Content-Type': 'application/zip', 'Content-Disposition': `attachment; filename="${vat}_${month}.zip"`, 'Cache-Control': 'private, no-store' },
  });
}
