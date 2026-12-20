import { connection } from 'next/server';
import { orderDocumentResponse } from '@/server/documents/order-documents';

/** The order's receipt (80 mm roll) as a PDF: with its simplified tax invoice, if it has one. */
export async function GET(_: Request, { params }: { params: Promise<{ number: string }> }) {
  await connection();
  return orderDocumentResponse('receipt', (await params).number);
}
