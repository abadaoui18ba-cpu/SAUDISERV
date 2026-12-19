import { redirect } from 'next/navigation';
import { SECTION_PATH } from '@/components/shell/nav';
import { homeSection } from '@/domain/roles';
import { requireViewer } from '@/server/viewer';

/** Everyone starts on their role's home screen; signed out, at sign-in. */
export default async function Home() {
  const viewer = await requireViewer();
  redirect(SECTION_PATH[homeSection(viewer.role)]);
}
