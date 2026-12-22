import type { ReactNode } from 'react';
import { PlainShell } from '@/components/shell/PlainShell';

/** A shop's welcome and its subscription page (decision 306). */
export default function PlanLayout({ children }: { children: ReactNode }) {
  return <PlainShell>{children}</PlainShell>;
}
