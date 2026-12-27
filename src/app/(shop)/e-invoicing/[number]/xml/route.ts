import { notFound } from 'next/navigation';
import { connection } from 'next/server';
import { canOpen } from '@/domain/roles';
import { riyadhStamp } from '@/domain/invoice';
import { einvXml } from '@/server/modules/einv/documents';
import { requireModule } from '@/server/viewer';

/** The invoice's XML, the legal original, under the name ZATCA gives such files: VAT number, date, time, number. */
export async function GET(_: Request, { params }: { params: Promise<{ number: string }> }) {
  await connection();
  const viewer = await requireModule('einv');
  if (!canOpen(viewer.role, 'finance')) notFound();
  const found = await einvXml(viewer, (await params).number);
  if (!found) notFound();
  const { date, time } = riyadhStamp(found.issuedAt);
  const file = `${found.vatNumber}_${date.replaceAll('-', '')}T${time.replaceAll(':', '')}_${found.number}.xml`;
  return new Response(found.xml, { headers: { 'Content-Type': 'application/xml; charset=utf-8', 'Content-Disposition': `attachment; filename="${file}"`, 'Cache-Control': 'private, no-store' } });
}
