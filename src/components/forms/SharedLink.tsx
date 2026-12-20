'use client';

import { useId, useRef, useState } from 'react';
import { buttonClass } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import { useActionForm } from './ActionForm';

/** The box's words, translated by the server page (client components get only the forms' messages). */
export interface SharedLinkLabels {
  link: string;
  copy: string;
  copied: string;
  whatsapp: string;
}

/**
 * The private link a form's action just made (FormState.share), shown this once: only its hash
 * is kept. Copy it, or send it on WhatsApp from this device.
 */
export function SharedLink({ labels }: { labels: SharedLinkLabels }) {
  const { state } = useActionForm();
  if (!state.share) return null;
  return <LinkBox key={state.share.url} url={state.share.url} whatsapp={state.share.whatsapp} labels={labels} />;
}

function LinkBox({ url, whatsapp, labels }: { url: string; whatsapp: string; labels: SharedLinkLabels }) {
  const [copied, setCopied] = useState(false);
  const field = useRef<HTMLInputElement>(null);
  const id = useId();

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
    } catch {
      // No clipboard (an old browser, or not allowed): select it to copy by hand.
      field.current?.select();
    }
  };

  return (
    <div className="flex w-full flex-col gap-2 rounded-lg border border-line bg-surface-2 p-2.5">
      <label htmlFor={`${id}-url`} className="text-xs font-semibold text-muted">
        {labels.link}
      </label>
      <input
        id={`${id}-url`}
        ref={field}
        readOnly
        value={url}
        dir="ltr"
        onFocus={(e) => e.currentTarget.select()}
        className="min-h-9 w-full min-w-0 rounded-md border border-line bg-surface px-2 text-[12.5px] text-ink max-wide:min-h-11"
      />
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={() => void copy()} className={buttonClass('secondary', 'sm')}>
          <Icon name="copy" size={16} />
          {labels.copy}
        </button>
        <a href={whatsapp} target="_blank" rel="noopener noreferrer" className={buttonClass('secondary', 'sm')}>
          <Icon name="send" size={16} />
          {labels.whatsapp}
        </a>
      </div>
      <p role="status" className="m-0 text-[12.5px] text-muted">
        {copied ? labels.copied : null}
      </p>
    </div>
  );
}
