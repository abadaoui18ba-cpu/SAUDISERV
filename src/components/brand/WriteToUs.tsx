import { getTranslations } from 'next-intl/server';
import { mailTo, whatsappTo } from '@/components/subscription/HowToSubscribe';
import { Icon } from '@/components/ui/Icon';
import { WhatsAppMark } from '@/components/ui/WhatsAppMark';
import { formatSaudiMobile } from '@/domain/phone';
import { ltr } from '@/i18n/text';
import { khaytContact } from '@/server/subscription';

/**
 * Where to write to Khayt's team, for someone who can't go on by themselves (decision 364): an account
 * turned off, a paused shop, a forgotten password. The address and the number are written out, so
 * they can be typed on another device too; each opens its app with the first words written. As
 * Khayt's team typed them in the console, or SUPPORT_EMAIL; with neither, `none`, or nothing.
 */
export async function WriteToUs({
  lead,
  about,
  shop = '',
  none,
  className = '',
}: {
  lead: string;
  about: 'forgot' | 'off' | 'paused';
  /** The paused shop's name, which the message says */
  shop?: string;
  none?: string;
  className?: string;
}) {
  const [t, contact] = await Promise.all([getTranslations('contact'), khaytContact()]);
  const whatsapp = contact.whatsapp ? whatsappTo(contact.whatsapp, t(`${about}.text`, { shop })) : null;
  if (!whatsapp && !contact.email) return none ? <p className={`m-0 ${className}`}>{none}</p> : null;
  const link = 'inline-flex min-h-11 items-center gap-1.5 font-semibold text-ink underline underline-offset-4 [overflow-wrap:anywhere] hover:no-underline';
  return (
    <div className={`flex flex-col ${className}`}>
      <p className="m-0">{lead}</p>
      <div className="flex flex-wrap gap-x-5">
        {contact.email ? (
          <a href={mailTo(contact.email, t(`${about}.subject`, { shop }))} className={link}>
            <Icon name="mail" className="flex-none" />
            <span dir="ltr">{contact.email}</span>
          </a>
        ) : null}
        {whatsapp && contact.whatsapp ? (
          <a href={whatsapp} target="_blank" rel="noopener noreferrer" className={link}>
            <WhatsAppMark className="flex-none" />
            {t('whatsappNumber', { number: ltr(formatSaudiMobile(contact.whatsapp)) })}
          </a>
        ) : null}
      </div>
    </div>
  );
}
