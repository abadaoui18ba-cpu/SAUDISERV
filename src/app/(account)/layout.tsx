import type { ReactNode } from 'react';
import { AppShell } from '@/components/shell/AppShell';
import { PlainShell } from '@/components/shell/PlainShell';
import { getViewer } from '@/server/viewer';

/**
 * My account is the person's, not the shop's (decision 365): inside the back office while their shop
 * opens, and in the plain frame when it is locked or paused, or when they are in no shop.
 */
export default async function AccountLayout({ children }: { children: ReactNode }) {
  const viewer = await getViewer();
  return viewer ? <AppShell viewer={viewer}>{children}</AppShell> : <PlainShell>{children}</PlainShell>;
}
