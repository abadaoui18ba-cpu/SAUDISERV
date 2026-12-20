import 'server-only';
import { colourName } from '@/components/studio/text';
import { riyadhDay, riyadhTime } from '@/domain/calendar';
import { designNumber } from '@/domain/design';
import { orderNumber } from '@/domain/order';
import { formatDate, formatDay, formatTime } from '@/i18n/format';
import { isolate, localName } from '@/i18n/text';
import type { OrderItemView, OrderView } from '../orders';
import { html, type Html } from './html';
import { documentPage, type DocumentContext } from './page';

/** The tag's paper: an 80 mm receipt-printer roll, cut where the tag ends. */
export const TAG_WIDTH_MM = 80;

const STYLE = `
@page{margin:0}
body{width:${TAG_WIDTH_MM}mm}
.tag{padding:4mm 4mm 6mm;display:flex;flex-direction:column;gap:2.5mm}
.tag header{text-align:center;border-bottom:1.5px dashed #16130f;padding-bottom:2mm}
.shop{font-size:12pt;font-weight:700}
.kind{text-align:center;font-size:8.5pt}
.number{text-align:center;font-size:30pt;font-weight:700;line-height:1.05}
.flags{display:flex;justify-content:center;flex-wrap:wrap;gap:2mm;font-size:9pt}
.tag dl{display:grid;grid-template-columns:auto 1fr;gap:1.4mm 3mm;font-size:9pt}
.tag dl>div{display:contents}
.tag dd{min-width:0;overflow-wrap:anywhere}
.key dd{font-weight:700;font-size:10pt}
.tag li+li{margin-top:1mm}
.small{font-size:8pt}
.pieces{text-align:center;border-top:1.5px dashed #16130f;padding-top:2mm;font-weight:700}
`;

/** A day and time in full: "Thursday, 17 December 2026, 5:00 pm". */
export function fullMoment(at: Date, locale: string): string {
  return `${formatDay(riyadhDay(at), locale, true)}${locale === 'ar' ? '، ' : ', '}${formatTime(riyadhTime(at), locale)}`;
}

/** The customer, and the person it is for when that is someone else. */
export function forWhom(order: OrderView): Html {
  return order.profile.relation === 'self' ? html`<bdi>${order.customer.name}</bdi>` : html`<bdi>${order.profile.name}</bdi> · <bdi>${order.customer.name}</bdi>`;
}

/** "D-214 · v1 · Soft white", or the add-ons of a piece ordered directly. */
export function itemDetail(item: OrderItemView, ctx: DocumentContext): Html | null {
  if (item.design) return html`<bdi dir="ltr">${designNumber(item.design.number)} · v${item.design.version}</bdi> · ${colourName(ctx.tc, item.design.spec.colour)}`;
  return item.addOns.length ? html`${item.addOns.map((a) => localName(ctx.locale, a.nameAr, a.nameEn)).join(' · ')}` : null;
}

export function itemName(item: OrderItemView, ctx: DocumentContext): string {
  return ctx.t('item', { quantity: item.quantity, name: localName(ctx.locale, item.garment.nameAr, item.garment.nameEn) });
}

/** "Taken: 12 December 2026, by Layla Hassan" */
export function takenText(order: OrderView, ctx: DocumentContext): string {
  return ctx.t('page.takenValue', { date: formatDate(order.createdAt, ctx.locale), name: isolate(localName(ctx.locale, order.createdByAr, order.createdByEn)) });
}

export function fittingText(order: OrderView, ctx: DocumentContext): string | null {
  const f = order.fitting;
  if (!f) return null;
  const at = fullMoment(f.at, ctx.locale);
  return f.status === 'done' ? ctx.t('page.fittingDone', { date: at }) : at;
}

/**
 * The order tag: goes with the cloth and the pieces, so anyone can tell whose they are and when
 * they are due. No prices, no mobile number and no pickup code: those stay with the customer.
 */
export function orderTagDocument(order: OrderView, ctx: DocumentContext): Promise<string> {
  const { t, locale } = ctx;
  const number = orderNumber(order.number);
  const pieces = order.items.reduce((sum, i) => sum + i.quantity, 0);
  const fitting = fittingText(order, ctx);
  const body = html`<main class="tag">
<header>
<p class="shop display">${localName(locale, ctx.shop.nameAr, ctx.shop.nameEn)}</p>
<p>${localName(locale, order.branch.nameAr, order.branch.nameEn)}</p>
</header>
<p class="kind">${t('print.tag')}</p>
<p class="number display num"><bdi dir="ltr">${number}</bdi></p>
${order.rush || order.type !== 'new' ? html`<p class="flags">${order.rush ? html`<span class="flag dark">${t('rush')}</span>` : null}${order.type !== 'new' ? html`<span class="flag">${t(`types.${order.type}`)}</span>` : null}</p>` : null}
<dl>
<div><dt>${t('page.customer')}</dt><dd>${forWhom(order)}</dd></div>
<div><dt>${t('page.items')}</dt><dd><ul>${order.items.map((i) => {
    const detail = itemDetail(i, ctx);
    return html`<li><b>${itemName(i, ctx)}</b>${detail ? html`<br><span class="small">${detail}</span>` : null}${i.note ? html`<br><bdi class="small pre">${i.note}</bdi>` : null}</li>`;
  })}</ul></dd></div>
<div class="key"><dt>${t('print.promised')}</dt><dd>${formatDay(order.promisedOn, locale, true)}</dd></div>
${fitting ? html`<div><dt>${t('page.fitting')}</dt><dd>${fitting}</dd></div>` : null}
<div><dt>${t('page.handover')}</dt><dd>${order.delivery ? t('page.deliveryDriver') : t('page.pickup')}</dd></div>
<div><dt>${t('page.taken')}</dt><dd>${takenText(order, ctx)}</dd></div>
</dl>
<p class="pieces">${t('print.pieces', { count: pieces })}</p>
</main>`;
  return documentPage({ locale, title: `${number} · ${t('print.tag')}`, style: STYLE, body });
}
