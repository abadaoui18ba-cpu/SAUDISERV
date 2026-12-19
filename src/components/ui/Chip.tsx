import type { ReactNode } from 'react';

export type ChipTone = 'idle' | 'good' | 'info' | 'late' | 'bad' | 'tape' | 'dark';

const TONE: Record<ChipTone, string> = {
  idle: 'bg-idle-bg text-idle',
  good: 'bg-good-bg text-good',
  info: 'bg-info-bg text-info',
  late: 'bg-late-bg text-late',
  bad: 'bg-bad-bg text-bad',
  tape: 'bg-tape text-tape-ink',
  dark: 'bg-ink text-surface',
};

/** A small status label (the prototype's `.chip`). Gold (tape) never carries a status. */
export function Chip({ tone = 'idle', children }: { tone?: ChipTone; children: ReactNode }) {
  return (
    <span className={`inline-flex items-center rounded-full px-[9px] py-0.5 text-[11.5px] font-bold whitespace-nowrap ${TONE[tone]}`}>
      {children}
    </span>
  );
}
