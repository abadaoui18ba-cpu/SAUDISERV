import { redirect } from 'next/navigation';
import { homePath } from '@/components/shell/nav';
import { getViewer, requireViewer } from '@/server/viewer';
import { currentDevice } from '@/server/workshop';

/** Everyone starts on their role's home screen; a workshop tablet on the workshop screen; signed out, at sign-in. */
export default async function Home() {
  if (!(await getViewer()) && (await currentDevice())) redirect('/workshop');
  const viewer = await requireViewer();
  redirect(homePath(viewer.role));
}
