import type { ReactNode } from 'react';

/** The foot of a phone step (prototype .mb-foot): its main action, always in view. */
export function TakeFoot({ children }: { children: ReactNode }) {
  return (
    <div className="sticky bottom-0 z-10 -mx-4 mt-auto flex flex-col gap-2 border-t border-line bg-surface px-4 pt-2.5 pb-[calc(14px+env(safe-area-inset-bottom))]">
      {children}
    </div>
  );
}
