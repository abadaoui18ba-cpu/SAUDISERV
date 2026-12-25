import type { Metadata } from 'next';
import { getLocale, getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { Frame } from '@/components/knowledge/Frame';
import { JsonLd } from '@/components/seo/JsonLd';
import { articleOf, ARTICLES } from '@/content/knowledge';
import type { Block } from '@/content/knowledge/types';
import type { Day } from '@/domain/calendar';
import { isLocale } from '@/i18n/config';
import { formatDay } from '@/i18n/format';
import { sharePicture, shareMetadata } from '@/i18n/share';
import { localPath } from '@/i18n/urls';
import { env } from '@/server/env';

type Props = { params: Promise<{ slug: string }> };

async function found(params: Props['params']) {
  const [{ slug }, requested] = await Promise.all([params, getLocale()]);
  const article = articleOf(slug);
  if (!article) notFound();
  return { article, locale: isLocale(requested) ? requested : ('ar' as const) };
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const [{ article, locale }, t] = await Promise.all([found(params), getTranslations('meta')]);
  const { title, description } = article[locale];
  return {
    ...shareMetadata({ title, description, locale, path: `/knowledge/${article.slug}`, siteName: t('title'), translated: true, type: 'article' }),
    title,
    description,
  };
}

function Body({ block, id }: { block: Block; id: string }) {
  if ('h' in block)
    return (
      <h2 id={id} className="mt-4 scroll-mt-4 font-display text-xl font-bold">
        {block.h}
      </h2>
    );
  if ('p' in block) return <p>{block.p}</p>;
  if ('table' in block)
    return (
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-start leading-7">
          <thead>
            <tr>
              {block.table.head.map((cell) => (
                <th key={cell} scope="col" className="border border-line bg-surface-2 p-2 text-start font-semibold">
                  {cell}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {block.table.rows.map((row) => (
              <tr key={row.join('|')}>
                {row.map((cell, i) => (
                  <td key={i} className="border border-line p-2 align-top">
                    {cell}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  const items = 'ul' in block ? block.ul : block.ol;
  const List = 'ul' in block ? 'ul' : 'ol';
  return (
    <List className={`flex flex-col gap-2 ps-6 ${'ul' in block ? 'list-disc' : 'list-decimal'}`}>
      {items.map((item) => (
        <li key={item}>{item}</li>
      ))}
    </List>
  );
}

/** One article, with others of its topic first under it. */
export default async function ArticlePage({ params }: Props) {
  const [{ article, locale }, t] = await Promise.all([found(params), getTranslations('knowledge')]);
  const text = article[locale];
  const path = `/knowledge/${article.slug}`;
  const site = env().APP_URL.replace(/\/$/, '');
  const url = `${site}${localPath(path, locale)}`;
  const next = [...ARTICLES.filter((a) => a !== article)].sort((a, b) => Number(b.topic === article.topic) - Number(a.topic === article.topic)).slice(0, 3);
  const khayt = { '@type': 'Organization', name: 'Khayt', alternateName: 'خيط', url: site };
  const headings = text.blocks.flatMap((block, i) => ('h' in block ? [{ id: `section-${i}`, title: block.h }] : []));
  return (
    <Frame path={path}>
      <JsonLd
        data={{
          '@context': 'https://schema.org',
          '@graph': [
            { '@type': 'Article', headline: text.title, description: text.description, inLanguage: locale, datePublished: article.published, dateModified: article.updated, mainEntityOfPage: url, author: khayt, publisher: khayt, abstract: text.summary, image: `${site}${sharePicture(locale)}` },
            { '@type': 'FAQPage', inLanguage: locale, mainEntity: text.faq.map((f) => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })) },
            {
              '@type': 'BreadcrumbList',
              itemListElement: [
                { '@type': 'ListItem', position: 1, name: t('name'), item: `${site}${localPath('/knowledge', locale)}` },
                { '@type': 'ListItem', position: 2, name: text.title, item: url },
              ],
            },
          ],
        }}
      />
      <article className="flex flex-col gap-4 leading-8">
        <p className="text-sm text-muted">{t(`topics.${article.topic}`)}</p>
        <h1 className="font-display text-3xl font-bold leading-snug">{text.title}</h1>
        <p className="text-sm text-muted">{t('updated', { date: formatDay(article.updated as Day, locale, true) })}</p>
        <section aria-labelledby="short-title" className="flex flex-col gap-1 rounded-[var(--r)] border border-line bg-surface p-4">
          <h2 id="short-title" className="font-display font-bold">
            {t('short')}
          </h2>
          <p>{text.summary}</p>
        </section>
        {headings.length > 1 ? (
          <nav aria-labelledby="contents-title">
            <h2 id="contents-title" className="font-display font-bold">
              {t('contents')}
            </h2>
            <ul className="ps-6 [list-style:disc]">
              {headings.map((h) => (
                <li key={h.id}>
                  <a href={`#${h.id}`} className="inline-flex min-h-11 items-center underline underline-offset-4">
                    {h.title}
                  </a>
                </li>
              ))}
            </ul>
          </nav>
        ) : null}
        {text.blocks.map((block, i) => (
          <Body key={i} block={block} id={`section-${i}`} />
        ))}
        <h2 className="mt-4 font-display text-xl font-bold">{t('faq')}</h2>
        {text.faq.map((f) => (
          <div key={f.q}>
            <h3 className="font-semibold">{f.q}</h3>
            <p>{f.a}</p>
          </div>
        ))}
        {text.sources ? (
          <p className="text-sm text-muted">
            {t('sources')}:{' '}
            {text.sources.map((source) => (
              <a key={source.url} href={source.url} rel="noopener" className="underline">
                {source.title}
              </a>
            ))}
          </p>
        ) : null}
      </article>
      <nav aria-labelledby="next-title" className="flex flex-col gap-2">
        <h2 id="next-title" className="font-display text-xl font-bold">
          {t('related')}
        </h2>
        <ul className="flex flex-col">
          {next.map((a) => (
            <li key={a.slug}>
              <a href={localPath(`/knowledge/${a.slug}`, locale)} className="inline-flex min-h-11 items-center underline underline-offset-4">
                {a[locale].title}
              </a>
            </li>
          ))}
          <li>
            <a href={localPath('/knowledge', locale)} className="inline-flex min-h-11 items-center font-semibold">
              {t('all')}
            </a>
          </li>
        </ul>
      </nav>
    </Frame>
  );
}
