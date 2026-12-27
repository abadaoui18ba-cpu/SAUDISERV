import { getTranslations } from 'next-intl/server';
import { mailTo, whatsappTo } from '@/components/subscription/HowToSubscribe';
import { Icon } from '@/components/ui/Icon';
import { WhatsAppMark } from '@/components/ui/WhatsAppMark';
import { khaytContact } from '@/server/subscription';

/**
 * "A question?" with Khayt's WhatsApp and email, as Khayt's team typed them in the console
 * (decision 296): on the landing page, while confirming the address, where a new owner may be
 * stuck, and once the shop is made. Nothing until the console has one of the two.
 */
export async function ContactLine({
  about,
  shop = '',
  className = '',
}: {
  about: 'start' | 'code' | 'shop';
  /** The new shop's name, which the message says */
  shop?: string;
  className?: string;
}) {
  const [t, contact] = await Promise.all([getTranslations('contact'), khaytContact()]);
  const whatsapp = contact.whatsapp ? whatsappTo(contact.whatsapp, t(`${about}.text`, { shop })) : null;
  if (!whatsapp && !contact.email) return null;
  const link = 'inline-flex min-h-11 items-center gap-1.5 px-1 font-semibold text-ink underline underline-offset-4';
  return (
    <p className={`m-0 flex flex-wrap items-center gap-x-2 text-[14px] ${className}`}>
      <span>{t(`${about}.ask`)}</span>
      {whatsapp ? (
        <a href={whatsapp} target="_blank" rel="noopener noreferrer" className={link}>
          <WhatsAppMark size={18} />
          {t('whatsapp')}
        </a>
      ) : null}
      {contact.email ? (
        <a href={mailTo(contact.email, t(`${about}.subject`, { shop }))} className={link}>
          <Icon name="mail" />
          {t('email')}
        </a>
      ) : null}
    </p>
  );
}
