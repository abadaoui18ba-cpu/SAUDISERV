import { connection } from 'next/server';
import { invoicePdfResponse } from '@/server/documents/invoice-documents';

/** A tax invoice or credit note as a PDF: the roll for a simplified one, else A4. */
export async function GET(_: Request, { params }: { params: Promise<{ number: string }> }) {
  await connection();
  return invoicePdfResponse((await params).number);
}
