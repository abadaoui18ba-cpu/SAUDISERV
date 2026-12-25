import 'server-only';
import type { getTranslations } from 'next-intl/server';
import { riyadhMoment } from '@/domain/calendar';
import { formatDate, formatMetres } from '@/i18n/format';
import { localName } from '@/i18n/text';
import { html } from '../../documents/html';
import { documentPage } from '../../documents/page';
import { qrDataUrl } from '../../qr';
import type { RollLabel } from './cloths';

/** The labels' paper: an 80 mm receipt-printer roll, as for the order tags. */
export const LABEL_WIDTH_MM = 80;

const STYLE = `
@page{margin:0}
body{width:${LABEL_WIDTH_MM}mm}
.label{padding:4mm;display:grid;grid-template-columns:1fr 25mm;gap:2mm 3mm;align-items:center}
.label+.label{border-top:1.5px dashed #16130f}
.cloth{grid-column:1/-1;font-size:13pt;font-weight:700;overflow-wrap:anywhere}
.cloth small{display:block;font-size:9pt;font-weight:400}
.what{font-size:8pt}
.number{font-size:44pt;font-weight:700;line-height:1}
.label img{width:25mm;height:25mm;display:block}
.label dl{grid-column:1/-1;display:grid;grid-template-columns:auto 1fr;gap:1mm 3mm;font-size:9.5pt}
.label dl>div{display:contents}
.label dd{font-weight:700;overflow-wrap:anywhere}
.scan{grid-column:1/-1;font-size:7.5pt}
`;

/**
 * A label for each roll: its number, large enough to read from the floor, its dye lot, and a code that
 * opens its page. Not how much is left, which would be wrong after the first cut; and not its price,
 * because the label hangs where anyone can read it.
 */
export async function rollLabelsDocument(rolls: readonly RollLabel[], { locale, address, t }: { locale: string; /** Khayt's address, for the code */ address: string; t: Awaited<ReturnType<typeof getTranslations<'stock.labelDoc'>>> }): Promise<string> {
  const labels = await Promise.all(
    rolls.map(async (r) => {
      const code = await qrDataUrl(new URL(`/stock/rolls/${r.number}`, address).href);
      return html`<section class="label">
<p class="cloth"><bdi>${localName(locale, r.nameAr, r.nameEn)}</bdi>${r.origin ? html`<small>${r.origin}</small>` : null}</p>
<div><p class="what">${t('roll')}</p><p class="number display num">${r.number}</p></div>
<img src="${code}" alt="">
<dl>
${r.lot ? html`<div><dt>${t('lot')}</dt><dd><bdi dir="ltr">${r.lot}</bdi></dd></div>` : null}
<div><dt>${t('length')}</dt><dd>${formatMetres(r.lengthCm, locale)}</dd></div>
<div><dt>${t('in')}</dt><dd>${formatDate(riyadhMoment(r.inOn), locale)}</dd></div>
</dl>
<p class="scan">${t('scan')}</p>
</section>`;
    }),
  );
  return documentPage({ locale, title: t('title'), style: STYLE, body: html`<main>${labels}</main>` });
}
