import { getLocale, getTranslations } from 'next-intl/server';
import type { GuideKey } from '@/domain/guide';
import { isLocale } from '@/i18n/config';
import { localPath } from '@/i18n/urls';
import { guideVideo } from '@/server/subscription';
import { PlayMark } from './GuidePlayer';

/**
 * The way to the guide's page from another one, at the chapter that helps there (decision 510): nothing
 * while the console has no film. A plain link: the guide's address says the language.
 */
export async function GuideLink({ says, chapter, className = '' }: { says: 'watch' | 'signUp' | 'setUp'; chapter?: GuideKey; className?: string }) {
  if (!(await guideVideo())) return null;
  const [t, requested] = await Promise.all([getTranslations('guide'), getLocale()]);
  return (
    <a
      href={`${localPath('/guide', isLocale(requested) ? requested : 'ar')}${chapter ? `?c=${chapter}` : ''}`}
      className={`inline-flex min-h-11 items-center gap-2 font-semibold text-ink underline underline-offset-4 ${className}`}
    >
      <PlayMark size={13} className="text-tape" />
      {t(`links.${says}`)}
    </a>
  );
}
