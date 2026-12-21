'use client';

import { useState } from 'react';
import { buttonClass } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';

/**
 * Copies one value (the IBAN) to the clipboard, and says so. Without a clipboard (an old browser,
 * or not allowed) the value is still on the page to select by hand.
 */
export function CopyText({ value, label, copied, describedBy }: { value: string; label: string; copied: string; describedBy?: string }) {
  const [done, setDone] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setDone(true);
      window.setTimeout(() => setDone(false), 2500);
    } catch {
      setDone(false);
    }
  };
  return (
    <>
      <button type="button" onClick={() => void copy()} aria-describedby={describedBy} className={buttonClass('secondary', 'sm')}>
        <Icon name={done ? 'check' : 'copy'} size={16} />
        {done ? copied : label}
      </button>
      <span role="status" className="sr-only">
        {done ? copied : ''}
      </span>
    </>
  );
}
