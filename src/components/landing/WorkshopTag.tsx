'use client';

import { useTranslations } from 'next-intl';
import { useId } from 'react';
import { buttonHex, colourHex } from '@/domain/catalog';
import { hasTassel, SAMPLE_ORDER, TAG_BUTTONS, TAG_COLOURS, TAG_GROUPS, TAG_OPTIONS } from './content';
import { useDesign } from './DesignContext';
import s from './landing.module.css';

/** The string the tag hangs from. */
export function TagString() {
  return (
    <svg className={s.string} viewBox="0 0 120 90" aria-hidden="true">
      <path d="M60 74 C 20 60, 10 20, 48 6 C 86 -6, 112 30, 60 74" fill="none" stroke="#E0B04A" strokeWidth="2.2" strokeLinecap="round" />
    </svg>
  );
}

/**
 * The workshop tag of the hero: the visitor designs the thobe here, with the catalog's own
 * choices and codes. Picking anything stops the show.
 */
export function WorkshopTag() {
  const t = useTranslations('landing.tag');
  const tc = useTranslations('catalog');
  const { design, choose } = useDesign();
  const id = useId();
  const tassel = hasTassel(design);
  const option = (group: string, code: string) => t(`options.${group}.${code}` as Parameters<typeof t>[0]);

  return (
    <aside className={`${s.tag} ${s.paper}`} aria-label={t('label')}>
      <TagString />
      <div className={s.tagTop}>
        <b>{SAMPLE_ORDER}</b>
        <span>{t('demo')}</span>
      </div>
      {TAG_GROUPS.map((group) => (
        <div key={group} className={s.row}>
          <span id={`${id}-${group}`} className={s.rowName}>
            {tc(`groups.${group}`)}
          </span>
          <div className={s.chips} role="group" aria-labelledby={`${id}-${group}`}>
            {TAG_OPTIONS[group].map((code) => {
              const off = group === 'placket' && tassel;
              return (
                <button key={code} type="button" className={s.chip} aria-pressed={!off && design[group] === code} disabled={off} onClick={() => choose(group, code)}>
                  {option(group, code)}
                </button>
              );
            })}
          </div>
          {group === 'placket' && tassel ? <p className={s.tassel}>{t('tassel')}</p> : null}
        </div>
      ))}
      <div className={s.row}>
        <span id={`${id}-colour`} className={s.rowName}>
          {t('colour')} · {tc(`colours.${design.colour}`)} <b className={s.figure}>{design.colour}</b>
        </span>
        <div className={s.chips} role="group" aria-labelledby={`${id}-colour`}>
          {TAG_COLOURS.map((code) => (
            <button
              key={code}
              type="button"
              className={s.swatch}
              style={{ background: colourHex(code) }}
              aria-label={`${tc(`colours.${code}`)} ${code}`}
              title={`${tc(`colours.${code}`)} ${code}`}
              aria-pressed={design.colour === code}
              onClick={() => choose('colour', code)}
            />
          ))}
        </div>
      </div>
      <div className={s.row}>
        <span id={`${id}-button`} className={s.rowName}>
          {t('buttons')} · {tc(`buttons.${design.button}`)} <b className={s.figure}>{design.button}</b>
        </span>
        <div className={s.chips} role="group" aria-labelledby={`${id}-button`}>
          {TAG_BUTTONS.map((code) => (
            <button
              key={code}
              type="button"
              className={s.swatch}
              style={{ background: buttonHex(code) }}
              aria-label={`${tc(`buttons.${code}`)} ${code}`}
              title={`${tc(`buttons.${code}`)} ${code}`}
              aria-pressed={design.button === code}
              onClick={() => choose('button', code)}
            />
          ))}
        </div>
      </div>
    </aside>
  );
}
