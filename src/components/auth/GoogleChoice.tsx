import { getTranslations } from 'next-intl/server';
import { googleHere } from '@/server/auth/google';
import { GoogleButton, OrLine } from './GoogleButton';

/**
 * "or", then "Continue with Google", where Google sign-in is set up. Google refuses to sign anyone
 * in inside another app's browser (a link opened in Instagram, TikTok or Snapchat): there a new
 * shop just signs up by email, and a page where the person may already use Google (`explain`) says
 * where it works.
 */
export async function GoogleChoice({ next, explain = false }: { next?: string | null; explain?: boolean }) {
  const google = await googleHere();
  if (google === 'off' || (google === 'refused' && !explain)) return null;
  const t = await getTranslations('auth');
  return (
    <>
      <OrLine label={t('signIn.or')} />
      {google === 'refused' ? <p className="m-0 text-[13.5px] text-muted">{t('google.inApp')}</p> : <GoogleButton label={t('google.button')} next={next} />}
    </>
  );
}
