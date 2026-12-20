import { connection } from 'next/server';
import { invoiceExportResponse } from '@/server/documents/invoice-export';

/** The month's invoices and credit notes: the list as CSV, or every PDF in a ZIP. */
export async function GET(request: Request) {
  await connection();
  return invoiceExportResponse(new URL(request.url));
}
