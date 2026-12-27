import { getLocale, getTranslations } from 'next-intl/server';
import type { ReactNode } from 'react';
import { PlanBar } from '@/components/subscription/PlanBar';
import { canManageShop } from '@/domain/roles';
import { localName } from '@/i18n/text';
import { openModules } from '@/server/modules/gate';
import type { Viewer } from '@/server/viewer';
import { BottomTabs } from './BottomTabs';
import { SideNav } from './SideNav';
import { TopBar } from './TopBar';

/** The back office: side menu on desktop, bottom tabs on phones. */
export async function AppShell({ viewer, children }: { viewer: Viewer; children: ReactNode }) {
  const [t, locale, modules] = await Promise.all([getTranslations('shell'), getLocale(), openModules(viewer)]);
  return (
    <div className="flex min-h-dvh">
      <a
        href="#main"
        className="absolute start-3 top-3 z-50 -translate-y-24 rounded-full bg-ink px-4 py-2 font-semibold text-bg focus:translate-y-0"
      >
        {t('skipToContent')}
      </a>
      {/* A printed page is the page alone, without the menus around it. */}
      <div className="contents print:hidden">
        <SideNav role={viewer.role} modules={modules} person={localName(locale, viewer.nameAr, viewer.nameEn)} />
      </div>
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="contents print:hidden">
          <TopBar shop={localName(locale, viewer.shopNameAr, viewer.shopNameEn)} isDemo={viewer.isDemo} owner={canManageShop(viewer.role)} />
          <PlanBar />
        </div>
        <main id="main" tabIndex={-1} className="flex w-full max-w-[1500px] flex-col gap-4 p-5 pb-28 outline-none max-wide:p-4 max-wide:pb-28 wide:pb-5">
          {children}
        </main>
      </div>
      <div className="contents print:hidden">
        <BottomTabs role={viewer.role} />
      </div>
    </div>
  );
}
