import { LOCALES } from '@/i18n/config';
import { localPath } from '@/i18n/urls';
import { ARTICLES } from '.';
import type { Article, ArticleText, Block } from './types';

/**
 * Khayt for AI tools, as plain Markdown at /llms.txt (what it is, and every guide with its address)
 * and /llms-full.txt (every guide whole). The llms.txt proposal; search engines don't need it.
 */
const ABOUT = [
  '# Khayt (خيط)',
  '',
  '> Khayt is web software that runs men’s tailoring shops and their workshops in Saudi Arabia: customers and measurements, design and customer approval, orders, the workshop, pickup, payments and tax invoices. Arabic first, English second.',
  '',
  '- 7 free days for a new shop. Signing up needs a Saudi mobile number; money is in Saudi riyals.',
  '- Tax invoices meet ZATCA’s generation phase. Khayt does not integrate with the Fatoora platform (phase two).',
  '- Fabric stock (rolls, dye lots, cloth held for each order, counts, supplies) is a section the shop switches on: in the free days, and on the plans that include it.',
  '- So are the products sold beside the thobe (shemaghs, igals, cufflinks, perfume, and whatever else the shop names and prices: what is left, counter sales, returns), purchasing (suppliers, purchase orders, what the shop owes), people (attendance, pay, leave), accounts (expenses, profit, VAT figures, a file for the accountant) and marketing (seasons, campaigns, offers, a loyalty card).',
  '- Not included: online payment by customers, paying wages or suppliers, filing the VAT return.',
];

const HEADINGS = { ar: 'أدلة بالعربية', en: 'Guides in English' } as const;

const address = (base: string, a: Article, locale: 'ar' | 'en') => `${base}${localPath(`/knowledge/${a.slug}`, locale)}`;

export function llmsIndex(base: string): string {
  const lists = LOCALES.flatMap((l) => ['', `## ${HEADINGS[l]}`, '', ...ARTICLES.map((a) => `- [${a[l].title}](${address(base, a, l)}): ${a[l].description}`)]);
  return [...ABOUT, ...lists, '', `Full text: ${base}/llms-full.txt`, ''].join('\n');
}

function markdown(block: Block): string {
  if ('h' in block) return `### ${block.h}`;
  if ('p' in block) return block.p;
  if ('ul' in block) return block.ul.map((x) => `- ${x}`).join('\n');
  if ('ol' in block) return block.ol.map((x, i) => `${i + 1}. ${x}`).join('\n');
  const row = (cells: string[]) => `| ${cells.join(' | ')} |`;
  return [row(block.table.head), row(block.table.head.map(() => '---')), ...block.table.rows.map(row)].join('\n');
}

const whole = (text: ArticleText) => [text.summary, ...text.blocks.map(markdown), ...text.faq.map((f) => `### ${f.q}\n\n${f.a}`)].join('\n\n');

export function llmsFull(base: string): string {
  const articles = LOCALES.flatMap((l) => ARTICLES.map((a) => `## ${a[l].title}\n\n${address(base, a, l)} (${a.updated})\n\n${whole(a[l])}`));
  return [ABOUT.join('\n'), ...articles, ''].join('\n\n');
}
