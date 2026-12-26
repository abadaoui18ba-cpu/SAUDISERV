import { getLocale, getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { connection } from 'next/server';
import { keepsStock } from '@/domain/modules/stock/access';
import { LABELS_AT_ONCE } from '@/domain/modules/stock/cloth';
import { env } from '@/server/env';
import { rollLabels } from '@/server/modules/stock/cloths';
import { LABEL_WIDTH_MM, rollLabelsDocument } from '@/server/modules/stock/label';
import { PrinterBusy, renderPdf } from '@/server/pdf';
import { requireModule } from '@/server/viewer';

/** GET /stock/labels?rolls=12,13: the labels of these rolls on an 80 mm roll of paper, as a PDF. If the browser that prints fails, the roll's page says so. */
export async function GET(request: Request) {
  await connection();
  const viewer = await requireModule('stock');
  if (!keepsStock(viewer.role)) notFound();
  const asked = (new URL(request.url).searchParams.get('rolls') ?? '').split(',').filter((n) => /^[1-9]\d{0,8}$/.test(n)).map(Number);
  const rolls = asked.length ? await rollLabels(viewer, asked.slice(0, LABELS_AT_ONCE)) : [];
  const [first] = rolls;
  if (!first) notFound();
  const [locale, t] = await Promise.all([getLocale(), getTranslations('stock.labelDoc')]);
  const file = rolls.length > 1 ? 'rolls.pdf' : `roll-${first.number}.pdf`;
  try {
    const pdf = await renderPdf(await rollLabelsDocument(rolls, { locale, address: env().APP_URL, t }), { kind: 'roll', widthMm: LABEL_WIDTH_MM });
    return new Response(new Uint8Array(pdf), { headers: { 'Content-Type': 'application/pdf', 'Content-Disposition': `inline; filename="${file}"`, 'Cache-Control': 'private, no-store' } });
  } catch (error) {
    if (error instanceof PrinterBusy) console.warn(`Printing ${file}: the printer is busy`);
    else console.error(`Printing ${file} failed`, error);
    return new Response(null, { status: 303, headers: { Location: `/stock/rolls/${first.number}?print=failed`, 'Cache-Control': 'no-store' } });
  }
}
