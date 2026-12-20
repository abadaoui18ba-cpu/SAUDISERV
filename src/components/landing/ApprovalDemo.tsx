'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useId, useMemo, useRef, useState } from 'react';
import { Wordmark } from '@/components/brand/Wordmark';
import { SignaturePad, type SignaturePadHandle } from '@/components/studio/SignaturePad';
import { ThobeFigure } from '@/components/thobe/ThobeFigure';
import { formatDateTime } from '@/i18n/format';
import { tagLook } from './content';
import { useDesign, useSaid } from './DesignContext';
import s from './landing.module.css';

/**
 * A sample of the customer's approval link, for the thobe designed on the hero's tag: the
 * customer signs and approves, which locks the design; any change on the tag afterwards makes a
 * new version that waits for a new signature. As on the real link, approving without a
 * signature only asks for one. Nothing leaves the page.
 */
export function ApprovalDemo({ brand }: { brand: string }) {
  const t = useTranslations('landing.approval.card');
  const screen = useTranslations('studio.screen');
  const statuses = useTranslations('catalog.statuses');
  const locale = useLocale();
  const { design, version, approvedAt, approve } = useDesign();
  const say = useSaid();
  const pad = useRef<SignaturePadHandle>(null);
  const hint = useId();
  // The version with ink on it, and the version whose approval asked for a signature first.
  const [inked, setInked] = useState<number | null>(null);
  const [unsigned, setUnsigned] = useState<number | null>(null);
  const look = useMemo(() => tagLook(design), [design]);
  const approved = approvedAt !== null;

  const confirm = () => {
    if (!pad.current?.signed()) {
      setUnsigned(version);
      return;
    }
    approve(formatDateTime(new Date(), locale));
  };

  const clear = () => {
    pad.current?.clear();
    setInked(null);
  };

  const note = approvedAt !== null ? t('locked', { time: approvedAt, next: version + 1 }) : version > 1 ? t('changed') : t('waiting');

  return (
    <div className={`${s.linkCard} ${s.paper} ${approved ? s.ok : ''}`} role="group" aria-label={t('label')}>
      <div className={s.lcTop}>
        <Wordmark label={brand} />
        <span className={s.status}>{approved ? statuses('approved') : statuses('sent')}</span>
      </div>
      <p className={s.lcSample}>{t('sample')}</p>
      <div className={s.lcDesign}>
        <ThobeFigure look={look} measurements={null} thumb />
        <div>
          <b>{say(design)}</b>
          <small>{t('version', { version })}</small>
        </div>
      </div>
      <div className={`k-sign ${s.sig}`}>
        <SignaturePad
          key={version}
          ref={pad}
          label={screen('signatureBox')}
          describedBy={hint}
          onStroke={() => {
            setInked(version);
            setUnsigned(null);
          }}
        />
        <span id={hint} className={s.sigHint} hidden={inked === version}>
          {screen('signHint')}
        </span>
        {approved ? <span className={s.stamp}>{statuses('approved')}</span> : null}
      </div>
      <div className={s.lcActions}>
        <button type="button" className={s.btn} disabled={approved} onClick={confirm}>
          {screen('confirm')}
        </button>
        <button type="button" className={`${s.btn} ${s.btnGhost}`} disabled={approved} onClick={clear}>
          {screen('clear')}
        </button>
      </div>
      {unsigned === version && !approved ? (
        <p className={s.alert} role="alert">
          {screen('signFirst')}
        </p>
      ) : null}
      <p className={s.lcNote} role="status">
        {note}
      </p>
    </div>
  );
}
