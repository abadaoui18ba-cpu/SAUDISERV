'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { clockParts } from '@/domain/subscription';

export interface ClockLabels {
  days: string;
  hours: string;
  minutes: string;
  seconds: string;
}

/**
 * The trial ticket's clock (the design's four boxes) and how much of the free days has gone. The
 * server says how long is left, so a device whose clock is wrong still counts right; when the time
 * is up the page is asked for again, and shows the shop locked.
 */
export function TrialClock({ msLeft, span, label, labels }: { msLeft: number; span: number; label: string; labels: ClockLabels }) {
  const router = useRouter();
  const [remaining, setRemaining] = useState(msLeft);
  useEffect(() => {
    const started = Date.now();
    const tick = () => setRemaining(Math.max(0, msLeft - (Date.now() - started)));
    const id = window.setInterval(tick, 1000);
    const done = window.setTimeout(() => router.refresh(), Math.max(0, msLeft) + 2_000);
    return () => {
      window.clearInterval(id);
      window.clearTimeout(done);
    };
  }, [msLeft, router]);

  const parts = clockParts(remaining);
  const boxes: [number, string][] = [
    [parts.days, labels.days],
    [parts.hours, labels.hours],
    [parts.minutes, labels.minutes],
    [parts.seconds, labels.seconds],
  ];
  const gone = span > 0 ? Math.min(100, Math.max(0, 100 - (remaining / span) * 100)) : 100;
  return (
    <>
      {/* Days first, read left to right in both languages, as the design has it. */}
      <div role="timer" aria-label={label} dir="ltr" className="grid grid-cols-4 gap-2">
        {boxes.map(([value, unit]) => (
          <div key={unit} aria-hidden="true" className={`rounded-xl px-1 pt-3 pb-2 text-center ${remaining > 0 ? 'bg-ink text-bg' : 'bg-muted text-bg'}`}>
            <b className="block font-display text-[clamp(1.5rem,6vw,2.1rem)] leading-none font-semibold [font-variant-numeric:tabular-nums]">{String(value).padStart(2, '0')}</b>
            <small className="text-[12px] opacity-75">{unit}</small>
          </div>
        ))}
      </div>
      <div aria-hidden="true" dir="ltr" className="h-1 overflow-hidden rounded bg-line">
        <i className="block h-full bg-tape" style={{ width: `${gone}%` }} />
      </div>
    </>
  );
}
