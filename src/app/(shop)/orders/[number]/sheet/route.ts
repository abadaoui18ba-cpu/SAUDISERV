import { connection } from 'next/server';
import { orderDocumentResponse } from '@/server/documents/order-documents';

/** The order's workshop sheet (A4, a page per piece) as a PDF. */
export async function GET(_: Request, { params }: { params: Promise<{ number: string }> }) {
  await connection();
  return orderDocumentResponse('sheet', (await params).number);
}
