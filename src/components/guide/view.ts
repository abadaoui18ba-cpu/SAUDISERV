import 'server-only';
import { getLocale, getTranslations } from 'next-intl/server';
import { clock, GUIDE_CHAPTERS } from '@/domain/guide';
import { isLocale } from '@/i18n/config';
import { guideVideo } from '@/server/subscription';
import type { GuideView } from './GuidePlayer';

/** Khayt's guide in the reader's language, for the parts that show it; null while the console has no film (decision 509). */
export async function guideView(): Promise<GuideView | null> {
  const video = await guideVideo();
  if (!video) return null;
  const [t, requested] = await Promise.all([getTranslations('guide'), getLocale()]);
  return {
    video,
    locale: isLocale(requested) ? requested : 'ar',
    words: { title: t('title'), chapters: t('chaptersTitle'), youtube: t('youtube') },
    chapters: GUIDE_CHAPTERS.map(({ key, at }) => {
      const name = t(`chapters.${key}`);
      return { key, at, name, time: clock(at), play: t('play', { chapter: name }) };
    }),
  };
}
