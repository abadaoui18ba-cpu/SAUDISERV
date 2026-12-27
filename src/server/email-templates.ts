import 'server-only';
import { EMAIL_CODE } from '@/domain/email';
import { RESET_LINK_MINUTES } from '@/domain/accounts';
import type { Locale } from '@/i18n/config';
import { html, markup, type Html } from './documents/html';
import { emailTexts } from './i18n';

/*
 * What Khayt's two emails say (decisions 271 and 301), in the language of the page that asked: an HTML
 * version and a text version of each. Every value is escaped by the `html` tag. The markup is
 * what email programs read: tables, inline styles, the brand's light colours, system fonts.
 */

export interface EmailContent {
  subject: string;
  html: string;
  text: string;
}

const COLOR = { page: '#fbf9f4', card: '#ffffff', soft: '#f1ede4', ink: '#16130f', muted: '#6b6359', line: '#e7e1d6', onInk: '#fbf9f4' };
const FONT = 'Tahoma, Segoe UI, Arial, sans-serif';
const MONO = 'Menlo, Consolas, Courier New, monospace';

/**
 * A sentence with values put in as markup (an address kept left to right, inside Arabic): the
 * translation is made with markers in their place, then split on them, so the words are escaped
 * and the values are the markup given.
 */
function sentence(translate: (values: Record<string, string>) => string, slots: Record<string, Html>): Html {
  const markers = Object.fromEntries(Object.keys(slots).map((name) => [name, `\uE000${name}\uE001`]));
  const parts = translate(markers).split(/\uE000(\w+)\uE001/);
  return html`${parts.map((part, i) => (i % 2 === 1 ? (slots[part] ?? '') : part))}`;
}

/** Text kept left to right, whatever the sentence around it. */
const ltrRun = (text: string) => html`<span dir="ltr" style="unicode-bidi:isolate;">${text}</span>`;

function page(locale: Locale, input: { subject: string; preview: string; body: Html; footer: string }): string {
  const dir = locale === 'ar' ? 'rtl' : 'ltr';
  const brand = locale === 'ar' ? 'خيط' : 'Khayt';
  return `<!doctype html>\n${markup(html`<html lang="${locale}" dir="${dir}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light">
<title>${input.subject}</title>
</head>
<body style="margin:0;padding:0;background:${COLOR.page};color:${COLOR.ink};">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;">${input.preview}</div>
<table role="presentation" dir="${dir}" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${COLOR.page};">
<tr><td align="center" style="padding:32px 12px;">
<table role="presentation" dir="${dir}" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:520px;background:${COLOR.card};border:1px solid ${COLOR.line};border-radius:14px;">
<tr><td dir="${dir}" style="padding:28px 28px 0;font-family:${FONT};font-size:26px;font-weight:bold;color:${COLOR.ink};">${brand}</td></tr>
<tr><td dir="${dir}" style="padding:16px 28px 28px;font-family:${FONT};font-size:16px;line-height:1.75;color:${COLOR.ink};">${input.body}</td></tr>
</table>
<table role="presentation" dir="${dir}" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:520px;">
<tr><td dir="${dir}" style="padding:16px 8px 0;font-family:${FONT};font-size:12px;line-height:1.6;color:${COLOR.muted};">${input.footer}</td></tr>
</table>
</td></tr>
</table>
</body>
</html>`)}\n`;
}

const paragraph = (content: Html | string, style = '') => html`<p style="margin:0 0 14px;${style}">${content}</p>`;

function hello(t: ReturnType<typeof emailTexts>, name: string | null): string {
  return name ? t('helloNamed', { name }) : t('hello');
}

/** `site`: the address people know Khayt by, without https:// (usekhayt.com). */
interface Common {
  locale: Locale;
  name: string | null;
  site: string;
}

/** The code that confirms an address (decision 267), and the link that does it in one click (decision 301). */
export function confirmationEmail(input: Common & { code: string; url: string }): EmailContent {
  const t = emailTexts(input.locale);
  const minutes = EMAIL_CODE.ttlMinutes;
  const subject = t('code.subject', { code: input.code });
  const footer = t('footer', { site: input.site });
  const button = html`<a href="${input.url}" style="display:inline-block;padding:12px 24px;background:${COLOR.ink};color:${COLOR.onInk};border-radius:999px;font-weight:bold;text-decoration:none;">${t('code.button')}</a>`;
  const body = html`${paragraph(hello(t, input.name))}${paragraph(t('code.lead'))}${paragraph(
    html`<span dir="ltr" style="display:inline-block;padding:12px 22px;background:${COLOR.soft};border-radius:10px;font-family:${MONO};font-size:30px;font-weight:bold;letter-spacing:6px;color:${COLOR.ink};">${input.code}</span>`,
  )}${paragraph(t('code.orButton'))}${paragraph(button)}${paragraph(t('code.valid', { minutes }))}${paragraph(
    html`${t('code.copy')}<br><a href="${input.url}" dir="ltr" style="color:${COLOR.ink};word-break:break-all;">${input.url}</a>`,
    `font-size:14px;color:${COLOR.muted};`,
  )}${paragraph(t('code.ignore'), `margin:0;font-size:14px;color:${COLOR.muted};`)}`;
  const text = [hello(t, input.name), t('code.lead'), input.code, t('code.orButton'), input.url, t('code.valid', { minutes }), t('code.ignore'), `--\n${footer}`].join('\n\n');
  return { subject, html: page(input.locale, { subject, preview: t('code.valid', { minutes }), body, footer }), text: `${text}\n` };
}

/** The link to choose a new password (decision 268). */
export function resetEmail(input: Common & { url: string; email: string }): EmailContent {
  const t = emailTexts(input.locale);
  const hours = RESET_LINK_MINUTES / 60;
  const subject = t('reset.subject');
  const footer = t('footer', { site: input.site });
  const button = html`<a href="${input.url}" style="display:inline-block;padding:12px 24px;background:${COLOR.ink};color:${COLOR.onInk};border-radius:999px;font-weight:bold;text-decoration:none;">${t('reset.button')}</a>`;
  const body = html`${paragraph(hello(t, input.name))}${paragraph(sentence((v) => t('reset.lead', v), { email: ltrRun(input.email) }))}${paragraph(button)}${paragraph(
    html`${t('reset.copy')}<br><a href="${input.url}" dir="ltr" style="color:${COLOR.ink};word-break:break-all;">${input.url}</a>`,
    `font-size:14px;color:${COLOR.muted};`,
  )}${paragraph(t('reset.valid', { hours }))}${paragraph(t('reset.ignore'), `margin:0;font-size:14px;color:${COLOR.muted};`)}`;
  const text = [hello(t, input.name), t('reset.lead', { email: input.email }), input.url, t('reset.valid', { hours }), t('reset.ignore'), `--\n${footer}`].join('\n\n');
  return { subject, html: page(input.locale, { subject, preview: t('reset.valid', { hours }), body, footer }), text: `${text}\n` };
}
