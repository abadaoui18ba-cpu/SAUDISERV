import type { Locale } from '@/i18n/config';

/** A knowledge article's body: headings, paragraphs and lists, in the order read. Plain text: nothing in it is HTML. */
export type Block = { h: string } | { p: string } | { ul: string[] } | { ol: string[] };

export type ArticleText = {
  title: string;
  /** The line under the title, and what a search result shows. At most 165 characters. */
  description: string;
  blocks: Block[];
  /** Where a reader checks what the article says about rules or dates. */
  sources?: { title: string; url: string }[];
};

export const TOPICS = ['tailoring', 'shop', 'tax'] as const;
export type Topic = (typeof TOPICS)[number];

export type Article = {
  /** The last part of its address: lowercase words and hyphens only, so that visits to it are recorded under its own name (src/domain/tracking.ts). */
  slug: string;
  topic: Topic;
  /** ISO days. `updated` moves with every change to what the article says. */
  published: string;
  updated: string;
} & Record<Locale, ArticleText>;
