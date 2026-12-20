/**
 * Markup for the printed documents (src/server/pdf.ts). Next.js refuses React's HTML renderer
 * inside route handlers, so the documents are written with this tag instead: every value put
 * into a template is escaped, unless it is itself markup made by `html` or `trusted`.
 */

const MARKUP = Symbol('markup');

export interface Html {
  readonly [MARKUP]: string;
}

export type HtmlValue = Html | string | number | null | undefined | false | readonly HtmlValue[];

const ESCAPES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

export function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (c) => ESCAPES[c] ?? c);
}

function isHtml(value: unknown): value is Html {
  return typeof value === 'object' && value !== null && MARKUP in value;
}

function render(value: HtmlValue): string {
  if (value === null || value === undefined || value === false) return '';
  if (isHtml(value)) return value[MARKUP];
  if (typeof value === 'string' || typeof value === 'number') return escapeHtml(String(value));
  return value.map(render).join('');
}

/** A piece of markup: `html\`<b>${name}</b>\`` escapes the name. Lists are joined; null, undefined and false leave nothing. */
export function html(strings: TemplateStringsArray, ...values: HtmlValue[]): Html {
  let out = strings[0] ?? '';
  values.forEach((value, i) => {
    out += render(value) + (strings[i + 1] ?? '');
  });
  return { [MARKUP]: out };
}

/** Markup this code made itself (the style sheet, data: addresses), never text from a person. */
export function trusted(markup: string): Html {
  return { [MARKUP]: markup };
}

export function markup(value: Html): string {
  return value[MARKUP];
}
