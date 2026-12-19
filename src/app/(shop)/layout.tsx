import type { ReactNode } from 'react';
import { AppShell } from '@/components/shell/AppShell';
import { requireViewer } from '@/server/viewer';

export default async function ShopLayout({ children }: { children: ReactNode }) {
  const viewer = await requireViewer();
  return <AppShell role={viewer.role}>{children}</AppShell>;
}
