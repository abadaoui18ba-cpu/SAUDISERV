import { redirect } from 'next/navigation';
import { SECTION_PATH } from '@/components/shell/nav';
import { homeSection } from '@/domain/roles';
import { getViewer } from '@/server/viewer';

/** Everyone starts on their role's home screen. */
export default async function Home() {
  const viewer = await getViewer();
  redirect(SECTION_PATH[homeSection(viewer.role)]);
}
