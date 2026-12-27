import { getTranslations } from 'next-intl/server';
import { Wordmark } from './Wordmark';

/**
 * The dark hero of the prototype's first page: the logo with its line, the promise, and a
 * loose zari thread led by a needle. Dark in both themes. On a phone it is a band with the logo,
 * its line and the thread, so the form below it is on the first screen.
 */
export async function Hero() {
  const t = await getTranslations();
  return (
    <section className="k-hero flex flex-col gap-3 rounded-[24px] bg-[#16130f] p-[clamp(22px,4vw,44px)] pb-[clamp(48px,5vw,64px)] text-[#fbf9f4] max-wide:rounded-[18px] max-wide:px-5 max-wide:pt-4 max-wide:pb-11">
      <div className="flex items-end gap-4 wide:mb-1.5">
        <Wordmark className="block w-[clamp(84px,12vw,150px)] flex-none text-[#fbf9f4]" label={t('meta.title')} />
        <p className="m-0 pb-1 text-[13px] font-bold text-[#e0b04a]">{t('auth.hero.kicker')}</p>
      </div>
      <p className="m-0 max-w-[24ch] font-display text-[clamp(24px,4vw,52px)] leading-[1.08] font-semibold tracking-[-0.03em] text-balance in-[[lang=ar]]:leading-[1.3] in-[[lang=ar]]:tracking-normal max-wide:hidden">
        {t('auth.hero.title')}
      </p>
      <p className="m-0 max-w-[60ch] text-[#a8a196] max-wide:hidden">{t('auth.hero.lead')}</p>
    </section>
  );
}
