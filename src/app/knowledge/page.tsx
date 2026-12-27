import type { Metadata } from 'next';
import { getLocale, getTranslations } from 'next-intl/server';
import { GuideLink } from '@/components/guide/GuideLink';
import { Frame } from '@/components/knowledge/Frame';
import { ARTICLES } from '@/content/knowledge';
import { TOPICS } from '@/content/knowledge/types';
import { isLocale } from '@/i18n/config';
import { shareMetadata } from '@/i18n/share';
import { localPath } from '@/i18n/urls';

export async function generateMetadata(): Promise<Metadata> {
  const [t, requested] = await Promise.all([getTranslations(), getLocale()]);
  const locale = isLocale(requested) ? requested : 'ar';
  const page = { title: t('knowledge.meta.title'), description: t('knowledge.meta.description') };
  return { ...shareMetadata({ ...page, locale, path: '/knowledge', siteName: t('meta.title'), translated: true }), title: { absolute: page.title }, description: page.description };
}

/** The knowledge center: every article, by topic. */
export default async function Knowledge() {
  const [t, requested] = await Promise.all([getTranslations('knowledge'), getLocale()]);
  const locale = isLocale(requested) ? requested : 'ar';
  return (
    <Frame path="/knowledge">
      <div className="flex flex-col gap-2">
        <h1 className="font-display text-3xl font-bold">{t('title')}</h1>
        <p className="text-muted">{t('lede')}</p>
        <GuideLink says="watch" className="self-start" />
      </div>
      {TOPICS.map((topic) => (
        <section key={topic} aria-labelledby={`topic-${topic}`} className="flex flex-col gap-3">
          <h2 id={`topic-${topic}`} className="font-display text-xl font-bold">
            {t(`topics.${topic}`)}
          </h2>
          <ul className="flex flex-col gap-3">
            {ARTICLES.filter((a) => a.topic === topic).map((a) => (
              <li key={a.slug}>
                <a href={localPath(`/knowledge/${a.slug}`, locale)} className="flex flex-col gap-1 rounded-[var(--r)] border border-line bg-surface p-4 hover:bg-surface-2">
                  <span className="text-lg font-semibold">{a[locale].title}</span>
                  <span className="text-muted">{a[locale].description}</span>
                </a>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </Frame>
  );
}
