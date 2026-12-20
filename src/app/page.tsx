import { redirect } from 'next/navigation';
import { SECTION_PATH } from '@/components/shell/nav';
import { homeSection } from '@/domain/roles';
import { getViewer, requireViewer } from '@/server/viewer';
import { currentDevice } from '@/server/workshop';

/** Everyone starts on their role's home screen; a workshop tablet on the workshop screen; signed out, at sign-in. */
export default async function Home() {
  if (!(await getViewer()) && (await currentDevice())) redirect('/workshop');
  const viewer = await requireViewer();
  redirect(SECTION_PATH[homeSection(viewer.role)]);
}
