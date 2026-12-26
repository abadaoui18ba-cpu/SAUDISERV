'use client';

import { useEffect, useRef, type KeyboardEvent as KeyPress } from 'react';
import { scanKey, type Scan } from '@/domain/modules/retail/scan';

/** For the forms that record a sale or a return: Enter in a field sends nothing, whether a scanner pressed it or a hand that typed a figure. Their button does. */
export function enterStays(e: KeyPress) {
  if (e.key === 'Enter' && e.target instanceof HTMLInputElement) e.preventDefault();
}

/** Types in a field for somebody: React hears it as if they had. */
function typeIn(field: HTMLInputElement | HTMLTextAreaElement, value: string) {
  Object.getOwnPropertyDescriptor(Object.getPrototypeOf(field) as object, 'value')?.set?.call(field, value);
  field.dispatchEvent(new Event('input', { bubbles: true }));
}

/**
 * Hears a barcode scanner wherever the cursor is on the page: on the button of the item read before it, whose Enter would
 * press it again, on "Cash", or in the figure somebody typed. What it typed goes to `read`, as it was typed and as an
 * English keyboard types it, and the field it landed in has back what it had. A field that is for a barcode (`data-code`) keeps it.
 */
export function useScanner(read: (codes: string[]) => void): void {
  const told = useRef(read);
  useEffect(() => {
    told.current = read;
  });
  useEffect(() => {
    let scan: Scan | null = null, field: HTMLInputElement | HTMLTextAreaElement | null = null, had = '';
    const key = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.repeat || e.isComposing) {
        scan = null;
        return;
      }
      const next = scanKey(scan, { key: e.key, code: e.code, at: e.timeStamp });
      // The first of what may be a barcode: this is what the field had before it.
      if (next.scan && next.scan !== scan && next.scan.typed.length === 1) {
        const on = document.activeElement;
        field = on instanceof HTMLInputElement || on instanceof HTMLTextAreaElement ? on : null;
        had = field?.value ?? '';
      }
      scan = next.scan;
      if (!next.read || field?.dataset.code !== undefined) return;
      e.preventDefault();
      e.stopPropagation();
      if (field && field.value !== had) typeIn(field, had);
      told.current(next.read);
    };
    // Before the page's own keys, which would take Enter for a press.
    window.addEventListener('keydown', key, true);
    return () => window.removeEventListener('keydown', key, true);
  }, []);
}
