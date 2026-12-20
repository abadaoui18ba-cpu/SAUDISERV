import { connection } from 'next/server';
import { linkPdfResponse } from '@/server/documents/invoice-documents';

/** One of the order's tax documents as a PDF, from the customer's receipt link. */
export async function GET(_: Request, { params }: { params: Promise<{ token: string; document: string }> }) {
  await connection();
  const { token, document } = await params;
  return linkPdfResponse(token, document);
}
