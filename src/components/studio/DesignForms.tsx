'use client';

import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useId, useRef, useState } from 'react';
import { ActionForm, FormMessage } from '@/components/forms/ActionForm';
import { SubmitButton } from '@/components/forms/fields';
import { IDLE, type FormAction } from '@/components/forms/state';
import { useServerAction } from '@/components/forms/useServerAction';
import { buttonClass } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import { useStudioEditor } from './context';
import type { SendState } from './state';

/**
 * Send for approval: the saved version goes to the customer as a private link. The link is
 * shown here once, to copy when the text message can't reach them; only its hash is kept. Once
 * that link no longer works (stopped, run out), it is no longer shown.
 */
export function SendForm({
  action,
  revision,
  again,
  linkOpen,
}: {
  action: (state: SendState, data: FormData) => Promise<SendState>;
  revision: number;
  again: boolean;
  /** Whether the version's latest link still works */
  linkOpen: boolean;
}) {
  const t = useTranslations('studio');
  const { dirty } = useStudioEditor();
  const [state, formAction, pending] = useServerAction(action, IDLE as SendState);
  const [copied, setCopied] = useState(false);
  const field = useRef<HTMLInputElement>(null);
  const id = useId();
  // The answer to a send, with its link, only while that link works; a refusal stays.
  const shown = linkOpen || state.status === 'error';

  const copy = async () => {
    if (!state.url) return;
    try {
      await navigator.clipboard.writeText(state.url);
      setCopied(true);
    } catch {
      // No clipboard (an old browser, or not allowed): select it to copy by hand.
      field.current?.select();
    }
  };

  return (
    <form action={formAction} className="flex flex-col gap-2">
      <input type="hidden" name="revision" value={revision} />
      <button type="submit" disabled={dirty || pending} aria-busy={pending || undefined} aria-describedby={dirty ? `${id}-save-first` : undefined} className={buttonClass('primary', 'md')}>
        <Icon name="send" />
        {again ? t('actions.sendAgain') : t('actions.send')}
      </button>
      {dirty ? (
        <p id={`${id}-save-first`} className="m-0 text-[12.5px] text-muted">
          {t('actions.saveFirst')}
        </p>
      ) : null}
      {state.message && shown ? (
        <div role={state.status === 'error' ? 'alert' : 'status'} className={`rounded-[10px] px-3 py-2 font-semibold ${state.status === 'error' ? 'bg-bad-bg text-bad' : 'bg-good-bg text-good'}`}>
          {state.message}
          {state.link ? (
            <>
              {' '}
              <Link href={state.link.href} className="text-inherit underline underline-offset-4">
                {state.link.label}
              </Link>
            </>
          ) : null}
        </div>
      ) : null}
      {state.url && shown ? (
        <div className="flex flex-col gap-1.5 rounded-lg border border-line bg-surface-2 p-2.5">
          <label htmlFor={`${id}-url`} className="text-xs font-semibold text-muted">
            {t('send.link')}
          </label>
          <div className="flex gap-2">
            <input
              id={`${id}-url`}
              ref={field}
              readOnly
              value={state.url}
              dir="ltr"
              onFocus={(e) => e.currentTarget.select()}
              className="min-h-9 w-full min-w-0 rounded-md border border-line bg-surface px-2 text-[12.5px] text-ink max-wide:min-h-11"
            />
            <button type="button" onClick={() => void copy()} className={buttonClass('secondary', 'sm', 'flex-none')}>
              <Icon name="copy" size={16} />
              {t('send.copyLink')}
            </button>
          </div>
          <p role="status" className="m-0 text-[12.5px] text-muted">
            {copied ? t('send.linkCopied') : t('send.shownOnce')}
          </p>
        </div>
      ) : null}
    </form>
  );
}

/** A small form of one button and its answer: copy the design, stop the link. */
export function DesignButtonForm({ action, label, icon, variant = 'secondary' }: { action: FormAction; label: string; icon?: 'copy' | 'x'; variant?: 'secondary' | 'danger' }) {
  return (
    <ActionForm action={action} className="flex flex-col gap-2">
      <SubmitButton variant={variant} className="self-start">
        {icon ? <Icon name={icon} size={16} /> : null}
        {label}
      </SubmitButton>
      <FormMessage />
    </ActionForm>
  );
}

/**
 * Order the approved version. Not while the editor holds changes: saving them starts a new
 * version, and leaving the page would lose them.
 */
export function OrderFromDesign({ href }: { href: string }) {
  const t = useTranslations('studio');
  const { dirty } = useStudioEditor();
  const id = useId();
  if (!dirty) {
    return (
      <Link href={href} className={buttonClass('primary', 'md')}>
        <Icon name="orders" />
        {t('orders.create')}
      </Link>
    );
  }
  return (
    <>
      <button type="button" disabled aria-describedby={`${id}-dirty`} className={buttonClass('primary', 'md')}>
        <Icon name="orders" />
        {t('orders.create')}
      </button>
      <p id={`${id}-dirty`} className="m-0 text-[12.5px] text-muted">
        {t('orders.dirty')}
      </p>
    </>
  );
}

/** Approve at the counter: the customer screen, straight at the signature. */
export function CounterApproveButton() {
  const t = useTranslations('studio');
  const { openScreen } = useStudioEditor();
  return (
    <button type="button" onClick={() => openScreen('sign')} className={buttonClass('secondary', 'md')}>
      <Icon name="edit" />
      {t('actions.counter')}
    </button>
  );
}
