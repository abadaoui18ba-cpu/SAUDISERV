'use client';

import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { useActionForm } from '@/components/forms/ActionForm';
import { SubmitButton, TextArea, TextField } from '@/components/forms/fields';
import { Bubble } from '@/components/messages/Bubble';
import { ButtonLink } from '@/components/ui/Button';
import { TEMPLATE_MAX } from '@/domain/messages';
import { CAMPAIGN_NAME_MAX, fillName, NAME_MARK } from '@/domain/modules/reach/texts';

type Lang = 'ar' | 'en';

export interface CampaignExample {
  /** The first of them, whose name stands in the example */
  first: string;
  /** The shop's name, before the words, and the line that stops offers, after them */
  shop: string;
  stop: string;
}

/** The owner's words to a group, with what the first of them will read beside them (decision 474). */
export function CampaignFields({ people, name, body, examples, byHand }: {
  people: number;
  name: string;
  body: Record<Lang, string>;
  /** English only when somebody of the group reads it */
  examples: { ar: CampaignExample; en: CampaignExample | null };
  byHand: boolean;
}) {
  const t = useTranslations('reach.campaign');
  const { state } = useActionForm();
  const [text, setText] = useState<Record<Lang, string>>({ ar: state.values?.bodyAr ?? body.ar, en: state.values?.bodyEn ?? body.en });
  const langs: { lang: Lang; field: 'bodyAr' | 'bodyEn'; example: CampaignExample }[] = [{ lang: 'ar', field: 'bodyAr', example: examples.ar }, ...(examples.en ? [{ lang: 'en' as const, field: 'bodyEn' as const, example: examples.en }] : [])];
  return (
    <>
      <TextField name="name" label={t('name')} hint={t('nameHint')} defaultValue={name} maxLength={CAMPAIGN_NAME_MAX} autoComplete="off" className="max-w-[420px]" />
      {langs.map(({ lang, field, example }) => (
        <div key={lang} className="grid items-start gap-4 wide:grid-cols-2">
          <TextArea
            name={field}
            label={t(field)}
            hint={t('bodyHint', { mark: NAME_MARK })}
            defaultValue={body[lang]}
            lang={lang}
            dir={lang === 'ar' ? 'rtl' : 'ltr'}
            rows={5}
            maxLength={TEMPLATE_MAX + 100}
            onInput={(e) => {
              const { value } = e.currentTarget;
              setText((now) => ({ ...now, [lang]: value }));
            }}
          />
          <div className="flex min-w-0 flex-col gap-1">
            <span className="text-xs font-semibold text-muted">{t(lang === 'ar' ? 'previewAr' : 'previewEn')}</span>
            <Bubble lang={lang} body={`${example.shop}: ${fillName(text[lang].trim(), example.first)}\n${example.stop}`} />
          </div>
        </div>
      ))}
      <div className="flex flex-wrap items-center gap-3">
        <SubmitButton>{t(byHand ? 'make' : 'send', { count: people })}</SubmitButton>
        <ButtonLink href="/marketing?tab=groups">{t('cancel')}</ButtonLink>
      </div>
    </>
  );
}
