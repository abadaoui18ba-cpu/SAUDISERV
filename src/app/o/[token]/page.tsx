import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getLocale, getTranslations } from 'next-intl/server';
import { LinkFrame } from '@/components/link/LinkFrame';
import { buttonClass } from '@/components/ui/Button';
import { Note } from '@/components/ui/Note';
import { isolate, localName } from '@/i18n/text';
import { openOptOut } from '@/server/messages';
import { stopOffersAction } from './actions';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('optOutLink');
  // The words of the link's preview where it is shared: the shop's customer reads them, so nothing about Khayt.
  return { title: t('title'), description: t('metaDescription'), robots: { index: false, follow: false }, referrer: 'no-referrer' };
}

/**
 * The link at the end of every offer (rule 12): one button stops the shop's offers, with no
 * sign-in. Opening the page changes nothing, so a link preview stops no one's offers. It shows
 * the shop only: never the customer's name or number.
 */
export default async function OptOutPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const page = await openOptOut(token);
  if (!page) notFound();
  const [locale, t] = await Promise.all([getLocale(), getTranslations('optOutLink')]);
  const shop = isolate(localName(locale, page.shop.nameAr, page.shop.nameEn));
  const title = 'k-title m-0 font-display text-[28px] leading-[1.2] font-semibold';
  return (
    <LinkFrame shop={page.shop} logoSrc={page.shop.hasLogo ? `/o/${token}/logo` : null} phone={page.phone}>
      <section className="flex max-w-xl flex-col items-start gap-3 py-4">
        {page.subscribed ? (
          <>
            <h1 className={title}>{t('ask', { shop })}</h1>
            <p className="m-0 text-base text-muted">{t('askBody', { shop })}</p>
            <form action={stopOffersAction.bind(null, token)}>
              <button type="submit" className={buttonClass('primary')}>
                {t('stop')}
              </button>
            </form>
          </>
        ) : (
          <>
            <h1 className={title}>{t('stoppedTitle')}</h1>
            <p className="m-0 text-base text-muted" role="status">
              {t('stoppedBody', { shop })}
            </p>
          </>
        )}
      </section>
      {page.shop.isDemo ? <Note tone="info">{t('demo')}</Note> : null}
    </LinkFrame>
  );
}
