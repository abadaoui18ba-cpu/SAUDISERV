import type { ReactNode } from 'react';
import { AppShell } from '@/components/shell/AppShell';
import { getViewer } from '@/server/viewer';

export default async function ShopLayout({ children }: { children: ReactNode }) {
  const viewer = await getViewer();
  return <AppShell role={viewer.role}>{children}</AppShell>;
}
