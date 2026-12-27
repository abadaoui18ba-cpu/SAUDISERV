'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useId, useState } from 'react';
import { useActionForm } from '@/components/forms/ActionForm';
import { FieldError, INPUT } from '@/components/forms/CellField';
import { buttonClass } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import { readSpot } from '@/domain/modules/team/attendance';
import { toLatinDigits } from '@/domain/phone';
import { formatMetres } from '@/i18n/format';
import { isolate } from '@/i18n/text';
import { whereNow } from './passkeys';

/** The owner stands in the shop: a phone that is less sure than this of where it is would put the zone's middle in the next street. */
const SURE = 60;

/** Further out than this, the device knows only the district: a computer, or a phone that may not say exactly. A step to the window changes nothing. */
const LOST = 500;

type Looking = { at: 'idle' | 'finding' | 'denied' | 'lost' } | { at: 'found' | 'unsure'; metres: number };

/** Where the shop is: read from the phone in the owner's hand, or pasted from Google Maps. */
export function SpotField({ spot }: { spot: string }) {
  const t = useTranslations('people.hours');
  const locale = useLocale();
  const id = useId();
  const { state } = useActionForm();
  const [typed, setTyped] = useState(state.values?.spot ?? spot);
  const [looking, setLooking] = useState<Looking>({ at: 'idle' });
  const error = state.errors?.spot, at = typed.trim() ? readSpot(toLatinDigits(typed)) : null;

  const find = async () => {
    setLooking({ at: 'finding' });
    const where = await whereNow();
    if (typeof where === 'string') return setLooking({ at: where });
    const metres = Math.round(where.accuracy);
    if (metres > SURE) return setLooking(metres > LOST ? { at: 'lost' } : { at: 'unsure', metres });
    setTyped(`${where.lat.toFixed(6)}, ${where.lng.toFixed(6)}`);
    setLooking({ at: 'found', metres });
  };
  const metres = 'metres' in looking ? isolate(formatMetres(looking.metres * 100, locale)) : '';
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-xs font-semibold text-muted">{t('spot')}</label>
      <div className="flex flex-wrap gap-2">
        <input
          id={id} name="spot" value={typed} onChange={(e) => setTyped(e.currentTarget.value)} dir="ltr" autoComplete="off" maxLength={600} placeholder="24.7136, 46.6753"
          aria-invalid={error ? true : undefined} aria-describedby={`${id}-hint${error ? ` ${id}-error` : ''}`} className={`${INPUT} flex-[1_1_240px]`}
        />
        <button type="button" onClick={() => void find()} disabled={looking.at === 'finding'} className={buttonClass('secondary')}>
          <Icon name="store" size={16} />
          {t(looking.at === 'finding' ? 'finding' : 'here')}
        </button>
      </div>
      <p id={`${id}-hint`} className="m-0 text-[12.5px] text-muted">{t('spotHint')}</p>
      <p role="status" className={`m-0 text-[12.5px] font-semibold empty:hidden ${looking.at === 'found' ? 'text-good' : 'text-late'}`}>
        {looking.at === 'found' ? t('found', { metres }) : looking.at === 'unsure' ? t('unsure', { metres }) : looking.at === 'denied' || looking.at === 'lost' ? t(looking.at) : null}
      </p>
      <FieldError id={`${id}-error`} error={error} />
      {at ? (
        <a href={`https://www.google.com/maps?q=${at.lat},${at.lng}`} target="_blank" rel="noopener noreferrer" className="self-start text-[13px] text-info underline underline-offset-[3px]">{t('map')}</a>
      ) : null}
    </div>
  );
}
