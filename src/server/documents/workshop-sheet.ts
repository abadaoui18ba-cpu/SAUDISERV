import 'server-only';
import { specLines } from '@/components/studio/spec-lines';
import { designNumber } from '@/domain/design';
import { fromMm, MEASURES } from '@/domain/measurements';
import { orderNumber } from '@/domain/order';
import { formatDate, formatDateTime, formatDay, formatMetres } from '@/i18n/format';
import { isolate, localName } from '@/i18n/text';
import type { PieceCloth } from '../modules/registry';
import type { OrderItemView, OrderView } from '../orders';
import { html, type Html } from './html';
import { fittingText, forWhom, itemName, takenText } from './order-tag';
import { documentPage, type DocumentContext } from './page';

const STYLE = `
@page{size:A4;margin:12mm}
.sheet{display:flex;flex-direction:column;gap:4mm;min-height:272mm;break-after:page}
.sheet:last-child{break-after:auto}
.sheet>section,.main,figure,.notes{break-inside:avoid}
.top{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:8mm;align-items:start;border-bottom:2px solid #16130f;padding-bottom:3mm}
.id{display:flex;flex-direction:column;gap:1mm}
.kind{font-weight:700}
.number{display:flex;flex-wrap:wrap;align-items:center;gap:2mm 4mm}
h1{font-size:28pt;line-height:1.05}
.facts{display:grid;grid-template-columns:auto auto;gap:1.2mm 4mm;font-size:9.5pt;align-content:start}
.facts>div{display:contents}
.facts dt{color:#6b6359}
.key dd{font-weight:700}
.main{display:grid;gap:6mm;align-items:start}
.main.pic{grid-template-columns:50mm minmax(0,1fr)}
figure{background:#edebe6;border-radius:3mm;padding:2mm;text-align:center}
figure img{display:block;width:100%;height:auto}
figcaption{margin-top:1mm;font-size:7.5pt;color:#6b6359}
h2{font-size:10.5pt;font-weight:700;margin-bottom:1.2mm}
.lead{margin-bottom:1mm}
.rows{font-size:9.5pt;columns:2;column-gap:7mm}
.rows>div{display:flex;justify-content:space-between;gap:3mm;border-bottom:1px solid #e7e1d6;padding:1mm 0;break-inside:avoid}
.rows dt{color:#6b6359}
.rows dd{font-weight:700;text-align:end}
.sw{display:inline-block;width:3mm;height:3mm;border-radius:50%;border:1px solid #b8b0a2;vertical-align:-0.3mm;margin-inline-end:1.5mm}
.strip{display:grid;grid-template-columns:repeat(9,minmax(0,1fr));gap:1.5mm;margin-bottom:1.2mm}
.strip>div{border:1px solid #16130f;border-radius:2mm;padding:1.2mm 1mm;text-align:center}
.strip dt{font-size:7.5pt;color:#6b6359}
.strip dd{font-size:14pt;font-weight:700}
.notes{display:grid;grid-auto-columns:minmax(0,1fr);grid-auto-flow:column;gap:4mm}
.box{border:1.5px solid #16130f;border-radius:2mm;padding:2.5mm 3mm}
.box.note{border-color:#a87412;background:#fbf6ea}
table{width:100%;border-collapse:collapse;font-size:9.5pt}
th{text-align:start;font-weight:400;color:#6b6359;border-bottom:1px solid #16130f;padding:1mm}
td{border-bottom:1px solid #e7e1d6;padding:2.2mm 1mm;vertical-align:middle}
td:first-child{width:42%}
.check{display:inline-block;width:4.2mm;height:4.2mm;border:1.2px solid #16130f;border-radius:1mm;margin-inline-end:2mm;vertical-align:-1mm}
.check svg{display:block;width:100%;height:100%}
footer{margin-top:auto;border-top:1px solid #e7e1d6;padding-top:2mm;font-size:8pt;color:#6b6359;display:flex;justify-content:space-between;gap:4mm}
`;

const TICK = html`<svg viewBox="0 0 24 24" fill="none" stroke="#16130f" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6L9 17l-5-5"/></svg>`;

/** The pieces' work stages, without the counter's (taken, ready, delivered). */
const WORK = new Set(['cut', 'sew', 'emb', 'fin', 'qc']);

/** The design as codes, or the garment and add-ons of a piece ordered directly. */
function what(item: OrderItemView, ctx: DocumentContext): Html {
  const { t, locale } = ctx;
  if (item.design) {
    const lines = specLines(ctx.ts, ctx.tc, item.design.spec, item.garment.code === 'kid_thobe');
    return html`<section>
<h2>${t('page.design')}</h2>
<p class="lead muted">${t('print.approved', { number: isolate(designNumber(item.design.number)), version: item.design.version, date: formatDate(item.design.approvedAt, locale) })}</p>
<dl class="rows">${lines.map(
      (l) =>
        html`<div><dt>${l.term}</dt><dd>${l.swatch ? html`<span class="sw" style="background:${l.swatch}"></span>` : null}${l.parts.map(
          (p, i) => html`${i > 0 ? ' · ' : null}${p.kind === 'code' ? html`<bdi dir="ltr">${p.text}</bdi>` : p.kind === 'typed' ? html`<bdi>${p.text}</bdi>` : p.text}`,
        )}</dd></div>`,
    )}</dl>
</section>`;
  }
  const addOns = item.addOns.map((a) => localName(locale, a.nameAr, a.nameEn));
  return html`<section>
<dl class="rows">
<div><dt>${t('print.garment')}</dt><dd>${localName(locale, item.garment.nameAr, item.garment.nameEn)}</dd></div>
${addOns.length ? html`<div><dt>${t('page.addOns')}</dt><dd>${addOns.join(' · ')}</dd></div>` : null}
</dl>
</section>`;
}

/**
 * What it is cut from, where the shop keeps its stock: with only this paper, nobody cuts another
 * cloth. The rolls aren't on it, since they can change until the cut: the cutter's screen has them.
 */
function clothBox(c: PieceCloth, ctx: DocumentContext): Html {
  const { t, locale } = ctx;
  const metres = (cm: number) => isolate(formatMetres(cm, locale));
  const known = c.cloth ? [isolate(localName(locale, c.cloth.nameAr, c.cloth.nameEn)), c.cm === null ? null : metres(c.cm)].filter(Boolean).join(' · ') : null;
  const said = c.state === 'own' ? (c.own ? t('print.cloth.own', { what: isolate(c.own.what), metres: metres(c.own.cm) }) : t('print.cloth.ownUnsaid')) : c.state === 'none' ? t('print.cloth.none') : null;
  return html`<section class="box${said || !known ? ' note' : ''}"><h2>${t('page.cloth.term')}</h2><p>${said ?? known ?? t('print.cloth.ask')}</p></section>`;
}

function measurements(item: OrderItemView, ctx: DocumentContext): Html {
  const { t, tcu, locale, unit } = ctx;
  const m = item.measurements;
  return html`<section>
<h2>${t('print.measurements', { unit: tcu(`units.${unit}`) })}</h2>
${
  m
    ? html`<dl class="strip">${MEASURES.map((k) => html`<div><dt>${tcu(`measures.${k}`)}</dt><dd class="num">${fromMm(m.values[k], unit)}</dd></div>`)}</dl>
<p class="muted">${tcu('passport.version', { date: formatDate(m.takenAt, locale), name: isolate(localName(locale, m.takenByAr ?? '–', m.takenByEn)), source: tcu(`sources.${m.source}`) })}</p>`
    : html`<p class="muted">${t('page.measurements.none')}</p>`
}
</section>`;
}

function stages(item: OrderItemView, ctx: DocumentContext): Html {
  const { t } = ctx;
  const at = item.stages.indexOf(item.stage);
  return html`<section>
<h2>${t('print.stages')}</h2>
<table>
<thead><tr><th>${t('print.stage')}</th><th>${t('print.doneBy')}</th><th>${t('print.date')}</th></tr></thead>
<tbody>${item.stages
    .filter((s) => WORK.has(s))
    .map((s) => html`<tr><td><span class="check">${item.stages.indexOf(s) < at ? TICK : null}</span>${t(`stages.${s}`)}</td><td></td><td></td></tr>`)}</tbody>
</table>
</section>`;
}

/**
 * The workshop sheet (the studio's "Workshop sheet", on paper): one A4 page per piece, with
 * every choice as a code, the measurements it is made from, the notes and the stages to sign.
 * `pictures` holds the front view each design piece's customer approved, as a data: address.
 */
export function workshopSheetDocument(order: OrderView, pictures: ReadonlyMap<string, string>, ctx: DocumentContext): Promise<string> {
  const { t, locale } = ctx;
  const number = orderNumber(order.number);
  const fitting = fittingText(order, ctx);
  const shop = localName(locale, ctx.shop.nameAr, ctx.shop.nameEn);
  const branch = localName(locale, order.branch.nameAr, order.branch.nameEn);
  const printed = t('print.printed', { date: formatDateTime(ctx.now, locale), name: isolate(ctx.printedBy) });

  const pages = order.items.map((item) => {
    const picture = pictures.get(item.id);
    return html`<section class="sheet">
<header class="top">
<div class="id">
<p><span class="kind">${t('print.sheet')}</span> · ${shop} · ${branch}</p>
<div class="number"><h1 class="display num"><bdi dir="ltr">${number}</bdi></h1>${order.rush ? html`<span class="flag dark">${t('rush')}</span>` : null}${order.type !== 'new' ? html`<span class="flag">${t(`types.${order.type}`)}</span>` : null}</div>
<p>${order.items.length > 1 ? html`<b>${t('print.position', { position: item.position, count: order.items.length })}</b> · ` : null}${itemName(item, ctx)}</p>
</div>
<dl class="facts">
<div><dt>${t('page.customer')}</dt><dd>${forWhom(order)}</dd></div>
<div class="key"><dt>${t('print.promised')}</dt><dd>${formatDay(order.promisedOn, locale, true)}</dd></div>
${fitting ? html`<div><dt>${t('page.fitting')}</dt><dd>${fitting}</dd></div>` : null}
<div><dt>${t('page.taken')}</dt><dd>${takenText(order, ctx)}</dd></div>
</dl>
</header>
<div class="main${picture ? ' pic' : ''}">
${picture ? html`<figure><img src="${picture}" alt=""><figcaption>${t('print.picture')}</figcaption></figure>` : null}
${what(item, ctx)}
</div>
${measurements(item, ctx)}
${item.cloth || item.note || order.customer.notes ? html`<div class="notes">
${item.cloth ? clothBox(item.cloth, ctx) : null}
${item.note ? html`<section class="box note"><h2>${t('page.note')}</h2><p class="pre"><bdi>${item.note}</bdi></p></section>` : null}
${order.customer.notes ? html`<section class="box"><h2>${ctx.tcu('page.notes')}</h2><p class="pre"><bdi>${order.customer.notes}</bdi></p></section>` : null}
</div>` : null}
${stages(item, ctx)}
<footer><span>${printed}</span><bdi class="num" dir="ltr">${number} · ${item.position}/${order.items.length}</bdi></footer>
</section>`;
  });
  return documentPage({ locale, title: `${number} · ${t('print.sheet')}`, style: STYLE, body: html`${pages}` });
}
