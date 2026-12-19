import 'server-only';
import { notFound } from 'next/navigation';
import { canOpen, type Role, type Section } from '@/domain/roles';

export interface Viewer {
  role: Role;
}

/**
 * Who is looking at the back office.
 * M0 has no sign-in yet: the shell is shown as the owner would see it, without any shop data.
 * M1 replaces this with the signed-in staff member and their shop.
 */
export async function getViewer(): Promise<Viewer> {
  return { role: 'owner' };
}

/** Every back-office page starts here: a role that may not open the section gets a 404. */
export async function requireSection(section: Section): Promise<Viewer> {
  const viewer = await getViewer();
  if (!canOpen(viewer.role, section)) notFound();
  return viewer;
}
