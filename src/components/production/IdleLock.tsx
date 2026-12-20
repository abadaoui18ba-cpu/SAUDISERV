'use client';

import { useRouter } from 'next/navigation';
import { useEffect } from 'react';

/**
 * The worker's time on the tablet ends a few minutes after their last action (the server keeps
 * it). When it has passed, the page is asked for again, and shows the names.
 */
export function IdleLock({ until }: { until: number }) {
  const router = useRouter();
  useEffect(() => {
    const id = window.setTimeout(() => router.refresh(), Math.max(0, until - Date.now()) + 5_000);
    return () => window.clearTimeout(id);
  }, [until, router]);
  return null;
}
