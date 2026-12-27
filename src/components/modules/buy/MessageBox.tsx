'use client';

import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { Bubble } from '@/components/messages/Bubble';
import { CopyText } from '@/components/subscription/CopyText';
import { buttonClass } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import { handUrl } from '@/domain/messages';

/** The message as the supplier reads it, with what it comes to or without: open it in WhatsApp, or copy it. */
export function MessageBox({ texts, lang, mobile }: { texts: { plain: string; priced: string | null }; lang: 'ar' | 'en'; mobile: string | null }) {
  const t = useTranslations('buy.fields');
  const [amount, setAmount] = useState(true);
  const text = amount && texts.priced ? texts.priced : texts.plain;
  return (
    <>
      <Bubble body={text} lang={lang} />
      {texts.priced ? (
        <label className="flex min-h-9 cursor-pointer items-center gap-2.5 max-wide:min-h-11">
          <input type="checkbox" checked={amount} onChange={(e) => setAmount(e.currentTarget.checked)} className="size-4 flex-none accent-[var(--ink)]" />
          {t('withTotal')}
        </label>
      ) : null}
      <div className="flex flex-wrap gap-2">
        {mobile ? (
          <a href={handUrl('whatsapp', mobile, text)} target="_blank" rel="noopener noreferrer" className={buttonClass('secondary', 'sm')}>
            <Icon name="chat" size={16} />
            {t('openWhatsapp')}
          </a>
        ) : null}
        <CopyText key={text} value={text} label={t('copy')} copied={t('copied')} />
      </div>
    </>
  );
}
