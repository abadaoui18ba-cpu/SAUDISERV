import type { Metadata } from 'next';
import { WorkerPhone } from '@/components/modules/team/WorkerPhone';
import { directionOf, WORDS } from '@/domain/modules/team/words';
import { isRobot } from '@/domain/tracking';
import { openWorkerPage } from '@/server/modules/team/phone';
import { userAgent } from '@/server/request';

// The words of the link's preview where it is shared: nothing of whose page it is.
export const metadata: Metadata = { title: { absolute: 'خيط · Khayt' }, description: 'الحضور والأجر · Attendance and pay', robots: { index: false, follow: false }, referrer: 'no-referrer' };

/**
 * A worker's own page (decision 450): opened by the private link that the owner sent them, in one of five
 * languages, with no app and no password. The service checks the link, the section and the shop. It isn't
 * recorded as a visit.
 */
export default async function WorkerOwnPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const page = await openWorkerPage(token, !isRobot(await userAgent()));
  return (
    <div lang={page.language} dir={directionOf(page.language)} className="min-h-dvh bg-bg">
      <WorkerPhone token={token} page={page} words={WORDS[page.language]} />
    </div>
  );
}
