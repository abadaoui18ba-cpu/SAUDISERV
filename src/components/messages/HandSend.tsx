'use client';

import { useTranslations } from 'next-intl';
import { unstable_isUnrecognizedActionError, unstable_rethrow } from 'next/navigation';
import { useOptimistic, useState, useTransition } from 'react';
import { handMessageAction } from '@/app/actions/messages';
import { buttonClass, iconButtonClass } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';

/** The buttons' words, translated by the server page (client components get only the forms' messages). */
export interface HandSendLabels {
  send: string;
  /** What the button does, said once under it */
  hint: string;
  again: string;
  copy: string;
  copied: string;
  mark: string;
  sent: string;
  undo: string;
  drop: string;
  dropped: string;
  back: string;
  changed: string;
}

/** Where the message stands: to send, sent, or put aside. */
type Task = 'waiting' | 'sent' | 'dropped';

/** Resolves once the page is on screen: opening WhatsApp on a phone hides it, and may cut its requests off. */
function onScreen(): Promise<void> {
  if (document.visibilityState === 'visible') return Promise.resolve();
  return new Promise((done) => {
    const seen = () => {
      if (document.visibilityState !== 'visible') return;
      document.removeEventListener('visibilitychange', seen);
      done();
    };
    document.addEventListener('visibilitychange', seen);
  });
}

/** Tells the server, and once more when the connection was cut while WhatsApp was open: asking twice changes nothing more. */
async function tell(id: string, change: 'sent' | 'back' | 'drop'): Promise<{ ok: boolean }> {
  try {
    return await handMessageAction(id, change);
  } catch (err) {
    unstable_rethrow(err);
    if (!(err instanceof TypeError)) throw err;
    await onScreen();
    return handMessageAction(id, change);
  }
}

/**
 * A message the shop sends itself (decision 342): one press opens the customer's chat in WhatsApp
 * with the message written, and marks it as sent. It can also be copied and sent another way, put
 * back when it didn't go, or put aside. The link is a plain one, so the phone's WhatsApp opens.
 * `small`: a row of a list, with less said.
 */
export function HandSend({ id, task, href, text, labels, small }: { id: string; task: Task; href: string; text: string; labels: HandSendLabels; small?: boolean }) {
  const t = useTranslations('forms');
  const [shown, show] = useOptimistic<Task>(task);
  const [, startTransition] = useTransition();
  const [copied, setCopied] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const change = (what: 'sent' | 'back' | 'drop') => {
    setProblem(null);
    setCopied(false);
    startTransition(async () => {
      show(what === 'sent' ? 'sent' : what === 'drop' ? 'dropped' : 'waiting');
      try {
        const { ok } = await tell(id, what);
        if (!ok) setProblem(labels.changed);
      } catch (err) {
        unstable_rethrow(err);
        setProblem(t(`unanswered.${unstable_isUnrecognizedActionError(err) ? 'updated' : err instanceof TypeError ? 'dropped' : 'failed'}`));
      }
    });
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
    } catch {
      // No clipboard (an old browser, or not allowed): the text is on the page to copy by hand.
      setCopied(false);
    }
  };

  const size = small ? 'sm' : 'md';
  const waiting = shown === 'waiting';
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        {shown === 'dropped' ? null : (
          // The same link before and after, so pressing it keeps its place and the keyboard's.
          <a
            href={href}
            target="_blank"
            rel="noopener"
            onClick={waiting ? () => change('sent') : undefined}
            className={buttonClass(waiting ? 'primary' : 'secondary', waiting ? size : 'sm', waiting && !small ? 'max-wide:w-full' : undefined)}
          >
            <Icon name="send" size={waiting && !small ? 18 : 16} />
            {waiting ? labels.send : labels.again}
          </a>
        )}
        {waiting ? (
          <>
            {small ? (
              <button type="button" onClick={() => void copy()} aria-label={labels.copy} title={labels.copy} className={iconButtonClass()}>
                <Icon name="copy" size={16} />
              </button>
            ) : (
              <button type="button" onClick={() => void copy()} className={buttonClass('secondary', 'sm')}>
                <Icon name="copy" size={16} />
                {labels.copy}
              </button>
            )}
            <button type="button" onClick={() => change('drop')} className={buttonClass('quiet', 'sm')}>
              {labels.drop}
            </button>
          </>
        ) : (
          <button type="button" onClick={() => change('back')} className={buttonClass('quiet', 'sm')}>
            {shown === 'sent' ? labels.undo : labels.back}
          </button>
        )}
      </div>
      <div role="status" className="text-[12.5px]">
        {waiting && copied ? (
          <span className="flex flex-wrap items-center gap-2 text-good">
            {labels.copied}
            <button type="button" onClick={() => change('sent')} className={buttonClass('secondary', 'sm')}>
              <Icon name="check" size={16} />
              {labels.mark}
            </button>
          </span>
        ) : waiting ? (
          small ? null : (
            <span className="text-muted">{labels.hint}</span>
          )
        ) : (
          <span className={`inline-flex items-center gap-1.5 font-semibold ${shown === 'sent' ? 'text-good' : 'text-muted'}`}>
            <Icon name={shown === 'sent' ? 'check' : 'x'} size={16} />
            {shown === 'sent' ? labels.sent : labels.dropped}
          </span>
        )}
      </div>
      {problem ? (
        <p role="alert" className="m-0 text-[12.5px] font-semibold text-bad">
          {problem}
        </p>
      ) : null}
    </div>
  );
}
