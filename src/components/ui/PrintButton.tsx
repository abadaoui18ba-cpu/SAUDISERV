'use client';

import { buttonClass } from './Button';
import { Icon } from './Icon';

/** Prints the page as it is, without the menus around it (AppShell). */
export function PrintButton({ label }: { label: string }) {
  return (
    <button type="button" onClick={() => window.print()} className={buttonClass('secondary', 'md', 'print:hidden')}>
      <Icon name="print" size={16} />
      {label}
    </button>
  );
}
