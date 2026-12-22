'use client';

import { useTranslations } from 'next-intl';
import { useRef, useState } from 'react';
import { ActionForm, FormMessage } from '@/components/forms/ActionForm';
import { SubmitButton, TextArea, TextField } from '@/components/forms/fields';
import type { FormAction } from '@/components/forms/state';
import { ButtonLink } from '@/components/ui/Button';
import { fillTemplate, smsParts, TEMPLATE_MAX, TEMPLATE_NAME_MAX, type Placeholder } from '@/domain/messages';

type Lang = 'ar' | 'en';

export interface TemplateExample {
  /** "Shop name: ", as the message starts */
  prefix: string;
  /** What follows the text: the line that stops offers, for marketing */
  suffix: string;
  /** Values like those the message will carry, to count its length */
  values: Partial<Record<Placeholder, string>>;
}

/**
 * Edits a message's words in Arabic and English. The values it may carry are listed, and a tap
 * puts one where the cursor is. Each language shows how long the message comes out once its values
 * are in, and how many text messages that makes (`countParts`: when a provider sends them).
 */
export function TemplateEditor({
  action,
  names,
  bodies,
  placeholders,
  examples,
  cancelHref,
  canReset,
  countParts,
}: {
  action: FormAction;
  /** A marketing message's names; none for a service message */
  names?: { nameAr: string; nameEn: string | null };
  bodies: Record<Lang, string>;
  placeholders: { name: Placeholder; label: string; required: boolean }[];
  examples: Record<Lang, TemplateExample>;
  cancelHref: string;
  /** A service message can go back to the original wording */
  canReset: boolean;
  countParts: boolean;
}) {
  const t = useTranslations('customerMessages.editor');
  const [text, setText] = useState<Record<Lang, string>>(bodies);
  const last = useRef<HTMLTextAreaElement | null>(null);

  const insert = (name: Placeholder) => {
    const area = last.current;
    if (!area) return;
    area.focus();
    area.setRangeText(`{${name}}`, area.selectionStart, area.selectionEnd, 'end');
    area.dispatchEvent(new Event('input', { bubbles: true }));
  };

  const count = (lang: Lang) => {
    const e = examples[lang];
    const full = `${e.prefix}${fillTemplate(text[lang], e.values)}${e.suffix}`;
    return smsParts(full);
  };

  const area = (lang: Lang) => {
    const c = count(lang);
    return (
      <div className="flex flex-col gap-1">
        <TextArea
          name={lang === 'ar' ? 'bodyAr' : 'bodyEn'}
          label={t(lang === 'ar' ? 'bodyAr' : 'bodyEn')}
          lang={lang}
          dir={lang === 'ar' ? 'rtl' : 'ltr'}
          rows={4}
          maxLength={TEMPLATE_MAX + 50}
          defaultValue={bodies[lang]}
          onFocus={(e) => {
            last.current = e.currentTarget;
          }}
          onChange={(e) => setText((now) => ({ ...now, [lang]: e.target.value }))}
        />
        <p className="m-0 text-[12.5px] text-muted" aria-live="polite">
          {countParts ? t('count', { length: c.length, parts: c.parts }) : t('length', { length: c.length })}
        </p>
      </div>
    );
  };

  return (
    <ActionForm action={action} className="flex flex-col gap-4">
      {names ? (
        <div className="grid gap-4 wide:grid-cols-2">
          <TextField name="nameAr" label={t('nameAr')} lang="ar" dir="rtl" maxLength={TEMPLATE_NAME_MAX} defaultValue={names.nameAr} />
          <TextField name="nameEn" label={t('nameEn')} lang="en" dir="ltr" maxLength={TEMPLATE_NAME_MAX} defaultValue={names.nameEn} optional />
        </div>
      ) : null}
      <div className="grid gap-4 wide:grid-cols-2">
        {area('ar')}
        {area('en')}
      </div>
      {placeholders.length ? (
        <div className="flex flex-col gap-1.5">
          <p className="m-0 text-xs font-semibold text-muted">{t('values')}</p>
          <ul className="m-0 flex list-none flex-wrap gap-1.5 p-0">
            {placeholders.map((p) => (
              <li key={p.name}>
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => insert(p.name)}
                  className="inline-flex min-h-8 cursor-pointer items-center gap-1.5 rounded-full border border-line bg-surface px-2.5 text-[12.5px] hover:border-ink max-wide:min-h-11"
                >
                  <bdi dir="ltr" className="font-mono text-xs">{`{${p.name}}`}</bdi>
                  <span>{p.label}</span>
                  {p.required ? <span className="text-muted">({t('required')})</span> : null}
                </button>
              </li>
            ))}
          </ul>
          <p className="m-0 text-[12.5px] text-muted">{t('valuesHint')}</p>
        </div>
      ) : (
        <p className="m-0 text-[12.5px] text-muted">{t('noValues')}</p>
      )}
      <FormMessage />
      <div className="flex flex-wrap gap-2">
        <SubmitButton name="intent" value="save">
          {t('save')}
        </SubmitButton>
        {canReset ? (
          <SubmitButton name="intent" value="reset" variant="secondary">
            {t('reset')}
          </SubmitButton>
        ) : null}
        <ButtonLink href={cancelHref} scroll={false}>
          {t('cancel')}
        </ButtonLink>
      </div>
    </ActionForm>
  );
}
