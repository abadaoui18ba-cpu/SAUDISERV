'use client';

import { useEffect, useState } from 'react';

/** On a phone, what it comes to stays in sight under the items being chosen, and leads to where it is settled: once that is on the screen, it gives way to it. */
export function GoBar({ to, what, go }: { /** The id of the part of the page it leads to */ to: string; what: string; go: string }) {
  const [there, setThere] = useState(false);
  useEffect(() => {
    const part = document.getElementById(to);
    if (!part) return;
    // The app's own bar and this one cover the foot of the screen: what is under them isn't seen yet.
    const watch = new IntersectionObserver(([entry]) => setThere(entry?.isIntersecting ?? false), { rootMargin: '0px 0px -150px' });
    watch.observe(part);
    return () => watch.disconnect();
  }, [to]);
  return (
    <a href={`#${to}`} className={`sticky bottom-[calc(76px+env(safe-area-inset-bottom))] z-10 flex min-h-12 items-center justify-between gap-3 rounded-card border border-line bg-surface px-4 font-semibold text-ink no-underline shadow-card wide:hidden ${there ? 'invisible' : ''}`}>
      <span className="[font-variant-numeric:tabular-nums]">{what}</span>
      <span className="text-info underline underline-offset-4">{go}</span>
    </a>
  );
}
