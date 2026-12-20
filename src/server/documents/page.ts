import 'server-only';
import type { getTranslations } from 'next-intl/server';
import type { Unit } from '@/domain/measurements';
import { fontFaces } from './fonts';
import { html, markup, trusted, type Html } from './html';

export type OrdersT = Awaited<ReturnType<typeof getTranslations<'orders'>>>;
export type CatalogT = Awaited<ReturnType<typeof getTranslations<'catalog'>>>;
export type StudioT = Awaited<ReturnType<typeof getTranslations<'studio'>>>;
export type CustomersT = Awaited<ReturnType<typeof getTranslations<'customers'>>>;

/** What every printed document needs besides its order. */
export interface DocumentContext {
  locale: string;
  now: Date;
  shop: { nameAr: string; nameEn: string | null; isDemo: boolean };
  /** Who printed it, in the document's language */
  printedBy: string;
  unit: Unit;
  t: OrdersT;
  tc: CatalogT;
  ts: StudioT;
  tcu: CustomersT;
}

/** The app's tokens in print: ink, muted text, lines, the zari gold. */
const BASE = `
*{box-sizing:border-box}
html{print-color-adjust:exact;-webkit-print-color-adjust:exact}
body{margin:0;color:#16130f;background:#fff;font:400 10pt/1.4 'Inter','IBM Plex Sans Arabic',sans-serif}
h1,h2,h3,p,dl,dd,figure{margin:0}
ul,ol{margin:0;padding:0;list-style:none}
b,strong{font-weight:700}
.display{font-family:'Inter',sans-serif}
:lang(ar) .display{font-family:'Inter','Alexandria','IBM Plex Sans Arabic',sans-serif}
.num{font-variant-numeric:tabular-nums}
.muted{color:#6b6359}
.flag{display:inline-block;border:1.5px solid #16130f;border-radius:4px;padding:0 6px;font-weight:700}
.flag.dark{background:#16130f;color:#fff}
.pre{white-space:pre-line}
`;

/** A complete document: Arabic right to left, English left to right, the app's typefaces, nothing to fetch. */
export async function documentPage({ locale, title, style, body }: { locale: string; title: string; style: string; body: Html }): Promise<string> {
  const faces = await fontFaces();
  return markup(html`<!DOCTYPE html>
<html lang="${locale}" dir="${locale === 'ar' ? 'rtl' : 'ltr'}">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; font-src data:; style-src 'unsafe-inline'">
<title>${title}</title>
<style>${trusted(faces)}${trusted(BASE)}${trusted(style)}</style>
</head>
<body>${body}</body>
</html>`);
}
