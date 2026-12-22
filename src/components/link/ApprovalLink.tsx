'use client';

import { useLocale, useTranslations } from 'next-intl';
import { startTransition, useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react';
import { IDLE, type FormAction, type FormState } from '@/components/forms/state';
import { useServerAction } from '@/components/forms/useServerAction';
import { designPicture } from '@/components/studio/picture';
import { SignaturePad, type SignaturePadHandle } from '@/components/studio/SignaturePad';
import { SpecRows } from '@/components/studio/SpecRows';
import { lookOf, type ThobeLook } from '@/components/thobe/spec';
import { ThobeFigure } from '@/components/thobe/ThobeFigure';
import { buttonClass } from '@/components/ui/Button';
import { Note } from '@/components/ui/Note';
import { CHANGE_NOTE_MAX } from '@/domain/design';
import { formatDate, formatMoney } from '@/i18n/format';
import { isolate } from '@/i18n/text';
import type { LinkPageView } from '@/server/links';

type Shown = NonNullable<LinkPageView['design']>;
type Panel = 'sign' | 'change';

/**
 * The design on the customer's approval link (the prototype's customer phone): the thobe,
 * every choice and the price; then the customer approves with a signature or asks for a
 * change with a note. Once approved it shows the approved version, locked.
 */
export function ApprovalLink({
  open,
  design,
  vat,
  approvedAt,
  expiresAt,
  changeRequest,
  changeRequestsLeft,
  approve,
  requestChange,
}: {
  /** Waiting for the customer's answer; otherwise approved */
  open: boolean;
  design: Shown;
  /** The shop's prices include VAT */
  vat: boolean;
  approvedAt: Date | null;
  expiresAt: Date;
  changeRequest: LinkPageView['changeRequest'];
  changeRequestsLeft: number;
  approve: FormAction;
  requestChange: FormAction;
}) {
  const t = useTranslations('customerLink.approval');
  const ts = useTranslations('studio');
  const locale = useLocale();
  const [view, setView] = useState<'front' | 'back'>('front');
  const [panel, setPanel] = useState<Panel | null>(null);
  const [approval, sendApproval, approving] = useServerAction(approve, IDLE);
  const [change, sendChange, sending] = useServerAction(requestChange, IDLE);
  // The answer to a change request is shown until the customer opens a panel again.
  const [seen, setSeen] = useState<FormState>(IDLE);
  const [signError, setSignError] = useState(false);
  const [preparing, setPreparing] = useState(false);
  const [signature, setSignature] = useState<string | null>(null);
  const pad = useRef<SignaturePadHandle>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const panelTitle = useRef<HTMLHeadingElement>(null);
  const look = useMemo(() => lookOf(design.spec, view), [design.spec, view]);

  const approved = approval.status === 'success';
  const asked = change.status === 'success' && change !== seen;
  const waiting = open && !approved;
  const shownPanel = waiting && !asked ? panel : null;

  const openPanel = (next: Panel | null) => {
    setSeen(change);
    setSignError(false);
    setPanel(next);
  };

  // A panel is read from its heading; the answer to a request or an approval from the title.
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    (shownPanel ? panelTitle.current : title.current)?.focus();
  }, [shownPanel, approved]);

  // Refused: the customer signs again, for what the page now shows. Without an answer, the signature stays to be sent again.
  useEffect(() => {
    if (approval.status === 'error' && !approval.unanswered) pad.current?.clear();
  }, [approval]);

  const confirm = async () => {
    const price = design.price;
    if (!price) return;
    if (!pad.current?.signed()) {
      setSignError(true);
      return;
    }
    setSignError(false);
    setPreparing(true);
    try {
      const [signed, picture] = await Promise.all([pad.current.toPng(), designPicture(design.spec, null)]);
      if (!signed || !picture) throw new Error('not drawn');
      setSignature(URL.createObjectURL(signed));
      const data = new FormData();
      data.set('shownTotal', String(price.total));
      data.set('signature', signed, 'signature.png');
      data.set('image', picture, 'design.png');
      startTransition(() => sendApproval(data));
    } catch {
      setSignError(true);
    } finally {
      setPreparing(false);
    }
  };

  let heading: string;
  let lead: ReactNode;
  if (approved) {
    heading = ts('screen.approved');
    lead = ts('screen.approvedHint');
  } else if (!open) {
    heading = t('approvedTitle');
    lead = `${approvedAt ? `${t('approvedOn', { date: formatDate(approvedAt, locale) })} ` : ''}${ts('screen.approvedHint')}`;
  } else {
    heading = t('ready');
    lead = t('readyHint');
  }

  let answer: ReactNode = null;
  if (shownPanel === 'sign') {
    answer = (
      <section aria-labelledby="link-sign-title" className="flex flex-col gap-3 rounded-card border border-line bg-surface p-4">
        <h2 id="link-sign-title" ref={panelTitle} tabIndex={-1} className="m-0 text-xl font-semibold outline-none">
          {ts('screen.check')}
        </h2>
        <p id="link-sign-hint" className="m-0 text-muted">
          {ts('screen.signHint')}
        </p>
        <div className="k-sign">
          <SignaturePad ref={pad} label={ts('screen.signatureBox')} describedBy="link-sign-hint" onStroke={() => setSignError(false)} />
        </div>
        {signError ? <Alert>{ts('screen.signFirst')}</Alert> : null}
        {approval.status === 'error' && approval.message ? <Alert>{approval.message}</Alert> : null}
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => openPanel(null)} className={buttonClass('secondary')}>
            {t('cancel')}
          </button>
          <button
            type="button"
            onClick={() => {
              pad.current?.clear();
              setSignError(false);
            }}
            className={buttonClass('secondary')}
          >
            {ts('screen.clear')}
          </button>
          <button
            type="button"
            disabled={!design.price || approving || preparing}
            aria-busy={approving || preparing || undefined}
            onClick={() => void confirm()}
            className={buttonClass('primary', 'md', 'flex-1')}
          >
            {approving || preparing ? ts('screen.approving') : ts('screen.confirm')}
          </button>
        </div>
      </section>
    );
  } else if (shownPanel === 'change') {
    const error = change.errors?.note;
    answer = (
      <form action={sendChange} noValidate aria-labelledby="link-change-title" className="flex flex-col gap-3 rounded-card border border-line bg-surface p-4">
        <h2 id="link-change-title" ref={panelTitle} tabIndex={-1} className="m-0 text-xl font-semibold outline-none">
          {t('change')}
        </h2>
        <div className="flex flex-col gap-1">
          <label htmlFor="link-change-note" className="font-semibold">
            {t('changeLabel')}
          </label>
          <textarea
            // React empties the form after it is sent; remounting puts back what the server returned.
            key={change.values?.note ?? ''}
            id="link-change-note"
            name="note"
            dir="auto"
            rows={4}
            maxLength={CHANGE_NOTE_MAX}
            defaultValue={change.values?.note ?? ''}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? 'link-change-hint link-change-error' : 'link-change-hint'}
            className="w-full rounded-lg border border-line bg-surface px-2.5 py-2 text-base text-ink aria-invalid:border-bad"
          />
          <p id="link-change-hint" className="m-0 text-[12.5px] text-muted">
            {t('changeHint', { max: CHANGE_NOTE_MAX })}
          </p>
          {error ? (
            <p id="link-change-error" className="m-0 text-[12.5px] font-semibold text-bad">
              {error}
            </p>
          ) : null}
        </div>
        {change.status === 'error' && change.message ? <Alert>{change.message}</Alert> : null}
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => openPanel(null)} className={buttonClass('secondary')}>
            {t('cancel')}
          </button>
          <button type="submit" disabled={sending} aria-busy={sending || undefined} className={buttonClass('primary', 'md', 'flex-1')}>
            {sending ? t('sending') : t('send')}
          </button>
        </div>
      </form>
    );
  } else if (waiting) {
    answer = (
      <div className="flex flex-col gap-3">
        {asked && change.message ? (
          <div role="status">
            <Note tone="good" icon="check">
              {change.message}
            </Note>
          </div>
        ) : null}
        {design.price ? (
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => openPanel('sign')} className={buttonClass('primary', 'md', 'min-h-[52px] flex-1 text-base')}>
              {t('approve')}
            </button>
            {changeRequestsLeft > 0 ? (
              <button type="button" onClick={() => openPanel('change')} className={buttonClass('secondary', 'md', 'min-h-[52px] flex-1 text-base')}>
                {t('change')}
              </button>
            ) : null}
          </div>
        ) : (
          <Note tone="late" icon="alert">
            {t('cantApprove')}
          </Note>
        )}
        {changeRequestsLeft > 0 ? null : <p className="m-0 text-muted">{t('noMoreRequests')}</p>}
      </div>
    );
  }

  return (
    <Layout
      design={design}
      look={look}
      view={view}
      setView={setView}
      title={title}
      heading={heading}
      lead={lead}
      price={design.price ? formatMoney(design.price.total, locale) : null}
      vat={vat}
      signature={approved ? signature : null}
      before={waiting ? <Asked request={changeRequest} /> : null}
      after={waiting ? <WorksUntil date={expiresAt} /> : null}
    >
      {answer}
    </Layout>
  );
}

/** The figure beside the details, or above them on a phone. */
function Layout({
  design,
  look,
  view,
  setView,
  title,
  heading,
  lead,
  price,
  vat,
  signature,
  before,
  after,
  children,
}: {
  design: Shown;
  look: ThobeLook;
  view: 'front' | 'back';
  setView: (view: 'front' | 'back') => void;
  title: RefObject<HTMLHeadingElement | null>;
  heading: string;
  lead: ReactNode;
  price: string | null;
  vat: boolean;
  /** Just drawn on this page */
  signature: string | null;
  before: ReactNode;
  after: ReactNode;
  children: ReactNode;
}) {
  const t = useTranslations('customerLink.approval');
  const ts = useTranslations('studio');
  return (
    <div className="grid items-start gap-6 wide:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
      <div className="k-stage relative grid place-items-center rounded-[20px] p-2.5 wide:sticky wide:top-4">
        <ThobeFigure
          look={look}
          measurements={null}
          label={ts(view === 'front' ? 'stage.figureFront' : 'stage.figureBack', { name: design.personName })}
          contain
          className="max-h-[76vh] max-wide:max-h-[54vh]"
        />
        <div role="group" aria-label={ts('stage.views')} className="absolute start-3 top-3 inline-flex gap-0.5 rounded-[22px] bg-surface p-[3px] shadow-card">
          {(['front', 'back'] as const).map((v) => (
            <button
              key={v}
              type="button"
              aria-pressed={view === v}
              onClick={() => setView(v)}
              className="min-h-11 cursor-pointer rounded-full px-3.5 font-semibold text-muted hover:text-ink aria-pressed:bg-ink aria-pressed:text-bg"
            >
              {ts(`stage.${v}`)}
            </button>
          ))}
        </div>
      </div>
      <div className="flex min-w-0 flex-col gap-4">
        <div className="flex flex-col gap-2">
          <p className="m-0 text-[13px] font-bold text-tape-text">{t('kicker', { number: isolate(design.number), version: design.version })}</p>
          <h1 ref={title} tabIndex={-1} className="m-0 font-display text-[30px] leading-[1.15] font-semibold outline-none max-wide:text-[26px]">
            {heading}
          </h1>
          <p className="m-0 text-base text-muted">{lead}</p>
        </div>
        {signature ? (
          // eslint-disable-next-line @next/next/no-img-element -- the signature just drawn on this page
          <img src={signature} alt={ts('screen.signature')} className="h-[96px] w-auto self-start rounded-xl border border-line bg-white p-1.5" />
        ) : null}
        {before}
        <SpecRows spec={design.spec} kid={design.kid} />
        <div className="flex items-baseline justify-between gap-3 border-t border-line pt-3">
          <span className="text-muted">{ts(vat ? 'screen.price' : 'screen.pricePlain')}</span>
          <b className="text-[28px] [font-variant-numeric:tabular-nums]">{price ?? '–'}</b>
        </div>
        {children}
        {after}
      </div>
    </div>
  );
}

function Asked({ request }: { request: LinkPageView['changeRequest'] }) {
  const t = useTranslations('customerLink.approval');
  const locale = useLocale();
  if (!request) return null;
  return (
    <Note tone="info" icon="edit">
      <p className="m-0">{t('asked', { date: formatDate(request.at, locale) })}</p>
      <p dir="auto" className="m-0 my-1.5 border-s-2 border-current ps-2.5 font-normal whitespace-pre-line text-ink">
        {request.note}
      </p>
      <p className="m-0">{t('askedHint')}</p>
    </Note>
  );
}

function WorksUntil({ date }: { date: Date }) {
  const t = useTranslations('customerLink.approval');
  const locale = useLocale();
  return <p className="m-0 text-[12.5px] text-muted">{t('worksUntil', { date: formatDate(date, locale) })}</p>;
}

function Alert({ children }: { children: ReactNode }) {
  return (
    <div role="alert">
      <Note tone="bad" icon="alert">
        {children}
      </Note>
    </div>
  );
}
