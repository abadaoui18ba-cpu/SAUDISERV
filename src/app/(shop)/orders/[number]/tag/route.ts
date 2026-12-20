import { connection } from 'next/server';
import { orderDocumentResponse } from '@/server/documents/order-documents';

/** The order's tag (80 mm roll) as a PDF. */
export async function GET(_: Request, { params }: { params: Promise<{ number: string }> }) {
  await connection();
  return orderDocumentResponse('tag', (await params).number);
}
