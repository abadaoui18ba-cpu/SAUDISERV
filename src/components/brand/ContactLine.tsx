import { getTranslations } from 'next-intl/server';
import { mailTo, whatsappTo } from '@/components/subscription/HowToSubscribe';
import { contactOf, subscriptionSettings } from '@/server/subscription';

/**
 * "A question?" with Khayt's WhatsApp and email, as Khayt's team typed them in the console
 * (decision 296): on the landing page and while confirming the address, where a new owner may be
 * stuck. Nothing until the console has one of the two.
 */
export async function ContactLine({ about, className = '', linkClassName = '' }: { about: 'start' | 'code'; className?: string; linkClassName?: string }) {
  const [t, contact] = await Promise.all([getTranslations('contact'), subscriptionSettings().then(contactOf)]);
  const whatsapp = contact.whatsapp ? whatsappTo(contact.whatsapp, t(`${about}.text`)) : null;
  if (!whatsapp && !contact.email) return null;
  const link = linkClassName || 'inline-flex min-h-11 items-center px-1 font-semibold text-ink underline underline-offset-4';
  return (
    <p className={`m-0 flex flex-wrap items-center gap-x-2 text-[14px] ${className}`}>
      <span>{t(`${about}.ask`)}</span>
      {whatsapp ? (
        <a href={whatsapp} target="_blank" rel="noopener noreferrer" className={link}>
          {t('whatsapp')}
        </a>
      ) : null}
      {contact.email ? (
        <a href={mailTo(contact.email, t(`${about}.subject`))} className={link}>
          {t('email')}
        </a>
      ) : null}
    </p>
  );
}
