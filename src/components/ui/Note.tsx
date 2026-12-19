import type { ReactNode } from 'react';
import { Icon, type IconName } from './Icon';

export type NoteTone = 'late' | 'info' | 'bad' | 'good';

const TONE: Record<NoteTone, string> = {
  late: 'bg-late-bg text-late',
  info: 'bg-info-bg text-info',
  bad: 'bg-bad-bg text-bad',
  good: 'bg-good-bg text-good',
};

/** A highlighted line with an icon (the prototype's `.note`): a preference, a caution, a warning. */
export function Note({ tone = 'late', icon = 'alert', children, className }: { tone?: NoteTone; icon?: IconName; children: ReactNode; className?: string }) {
  return (
    <div className={['flex items-start gap-2 rounded-lg px-3 py-2.5 font-medium', TONE[tone], className].filter(Boolean).join(' ')}>
      <Icon name={icon} size={16} className="mt-0.5 flex-none" />
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}
