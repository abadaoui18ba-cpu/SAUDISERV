'use client';

import { useRouter } from 'next/navigation';
import { useEffect } from 'react';

/**
 * Asks the server for this page again when the person comes back to it, and every few seconds while
 * it is in view (unless they are typing in a field): once the address is confirmed elsewhere, with
 * the email's button on this device or another, the page moves on by itself (decision 301).
 */
export function MovesOn({ every = 5_000 }: { every?: number }) {
  const router = useRouter();
  useEffect(() => {
    const typing = () => {
      const field = document.activeElement;
      return field instanceof HTMLInputElement && field.value !== '';
    };
    const back = () => {
      if (document.visibilityState === 'visible') router.refresh();
    };
    const look = () => {
      if (document.visibilityState === 'visible' && !typing()) router.refresh();
    };
    document.addEventListener('visibilitychange', back);
    window.addEventListener('focus', back);
    const id = window.setInterval(look, every);
    return () => {
      document.removeEventListener('visibilitychange', back);
      window.removeEventListener('focus', back);
      window.clearInterval(id);
    };
  }, [router, every]);
  return null;
}
