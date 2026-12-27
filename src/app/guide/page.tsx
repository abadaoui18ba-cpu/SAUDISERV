import type { Metadata } from 'next';
import { getLocale, getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { GuidePlayer } from '@/components/guide/GuidePlayer';
import { guideView } from '@/components/guide/view';
import { Frame } from '@/components/knowledge/Frame';
import { chapterNamed } from '@/domain/guide';
import { isLocale } from '@/i18n/config';
import { shareMetadata } from '@/i18n/share';

export async function generateMetadata(): Promise<Metadata> {
  const [t, requested] = await Promise.all([getTranslations(), getLocale()]);
  const locale = isLocale(requested) ? requested : 'ar';
  const page = { title: t('guide.meta.title'), description: t('guide.meta.description') };
  return { ...shareMetadata({ ...page, locale, path: '/guide', siteName: t('meta.title'), translated: true }), title: { absolute: page.title }, description: page.description };
}

/**
 * Khayt's guide, for anyone (decision 510): the film that shows the whole platform and its chapters.
 * `?c=stock` opens it at a chapter. There is no such page until the console has the film's link.
 */
export default async function Guide({ searchParams }: { searchParams: Promise<{ c?: string | string[] }> }) {
  const [t, guide, { c }] = await Promise.all([getTranslations('guide'), guideView(), searchParams]);
  if (!guide) notFound();
  return (
    <Frame path="/guide">
      <div className="flex flex-col gap-2">
        <h1 className="font-display text-3xl font-bold">{t('title')}</h1>
        <p className="text-muted">{t('lead')}</p>
      </div>
      <GuidePlayer guide={guide} from={chapterNamed(c)} />
    </Frame>
  );
}
