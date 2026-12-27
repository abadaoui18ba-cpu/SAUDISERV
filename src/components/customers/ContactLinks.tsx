import { getTranslations } from 'next-intl/server';
import { buttonClass } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import { whatsappUrl } from '@/domain/phone';

/** Calls the customer, or opens their chat in the shop's own WhatsApp. The number itself stays masked on the page (decision 47). */
export async function ContactLinks({ mobile, className = '' }: { mobile: string; className?: string }) {
  const t = await getTranslations('customers');
  const chat = whatsappUrl(mobile);
  return (
    <span className={`flex flex-wrap gap-2 ${className}`}>
      <a href={`tel:${mobile}`} className={buttonClass('secondary', 'sm')}>
        <Icon name="phone" size={16} />
        {t('contact.call')}
      </a>
      {chat ? (
        <a href={chat} target="_blank" rel="noopener noreferrer" className={buttonClass('secondary', 'sm')}>
          <Icon name="chat" size={16} />
          {t('contact.whatsapp')}
        </a>
      ) : null}
    </span>
  );
}
