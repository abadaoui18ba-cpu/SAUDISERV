'use client';

import { useRouter } from 'next/navigation';
import { useEffect } from 'react';

/**
 * The worker's time on the tablet ends a few minutes after their last action (the server keeps
 * it). When it has passed, the page is asked for again, and shows the names. The server says how
 * long is left, so a tablet whose clock is wrong still asks at the right time; `until` (when it
 * ends, as the server keeps it) starts the wait again after an action.
 */
export function IdleLock({ until, left }: { until: string; left: number }) {
  const router = useRouter();
  useEffect(() => {
    const id = window.setTimeout(() => router.refresh(), Math.max(0, left) + 2_000);
    return () => window.clearTimeout(id);
  }, [until, left, router]);
  return null;
}
