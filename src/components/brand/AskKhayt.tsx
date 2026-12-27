import { getTranslations } from 'next-intl/server';
import { HelpMenu } from '@/components/guide/HelpMenu';
import { guideView } from '@/components/guide/view';
import { mailTo, whatsappTo } from '@/components/subscription/HowToSubscribe';
import { Icon } from '@/components/ui/Icon';
import { WhatsAppMark } from '@/components/ui/WhatsAppMark';
import { formatSaudiMobile } from '@/domain/phone';
import { khaytContact } from '@/server/subscription';

/**
 * How a shop's owner reaches Khayt's team from inside the shop (decision 378): the WhatsApp number and
 * the email address typed in the console (decision 296). Each opens its app with the shop's name
 * already written. The one that isn't typed doesn't show.
 */

/** On the dashboard, the number and the address written out, so they can be used on another device too. */
export async function AskKhayt({ shop }: { shop: string }) {
  const [t, contact] = await Promise.all([getTranslations('contact'), khaytContact()]);
  const whatsapp = contact.whatsapp ? whatsappTo(contact.whatsapp, t('shop.text', { shop })) : null;
  if (!whatsapp && !contact.email) return null;
  const link = 'inline-flex min-h-11 items-center gap-1.5 font-semibold text-ink underline underline-offset-4 [overflow-wrap:anywhere] hover:no-underline';
  return (
    <section aria-labelledby="ask-khayt" className="flex flex-wrap items-center gap-x-6 rounded-card border border-line bg-surface px-4 py-1.5 max-wide:pt-3">
      <p id="ask-khayt" className="m-0 font-semibold wide:flex-1">
        {t('shop.ask')}
      </p>
      <div className="flex flex-wrap items-center gap-x-5 max-wide:basis-full max-wide:gap-x-4 max-wide:text-[13.5px]">
        {whatsapp && contact.whatsapp ? (
          <a href={whatsapp} target="_blank" rel="noopener noreferrer" className={link}>
            <WhatsAppMark size={22} className="flex-none" />
            <span className="sr-only">{t('whatsapp')}</span>
            <span dir="ltr">{formatSaudiMobile(contact.whatsapp)}</span>
          </a>
        ) : null}
        {contact.email ? (
          <a href={mailTo(contact.email, t('shop.subject', { shop }))} className={link}>
            <Icon name="mail" size={20} className="flex-none" />
            <span dir="ltr">{contact.email}</span>
          </a>
        ) : null}
      </div>
    </section>
  );
}

/**
 * In the bar above every page, one press away wherever somebody is stuck: the page's chapter of the guide,
 * and for the owner a question on WhatsApp (decision 512). While the console has no film, WhatsApp alone.
 */
export async function Help({ shop, owner }: { shop: string; owner: boolean }) {
  const [t, tg, contact, guide] = await Promise.all([getTranslations('contact'), getTranslations('guide'), khaytContact(), guideView()]);
  const whatsapp = owner && contact.whatsapp ? whatsappTo(contact.whatsapp, t('shop.text', { shop })) : null;
  if (guide) return <HelpMenu guide={guide} words={{ help: t('shop.help'), page: tg('page'), whatsapp: tg('whatsapp'), close: tg('close') }} whatsapp={whatsapp} />;
  if (!whatsapp) return null;
  return (
    <a
      href={whatsapp}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={t('shop.helpLabel')}
      className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-full border border-line bg-surface px-3.5 font-semibold text-ink no-underline hover:bg-surface-2 max-wide:min-h-11"
    >
      <WhatsAppMark className="flex-none" />
      {/* The word gives its place on the narrowest phones, where the bar would take two lines. */}
      <span className="max-[359px]:hidden">{t('shop.help')}</span>
    </a>
  );
}
