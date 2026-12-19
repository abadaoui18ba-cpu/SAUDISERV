import { getTranslations } from 'next-intl/server';
import { Icon } from '@/components/ui/Icon';
import type { Role } from '@/domain/roles';
import { NavLink } from './NavLink';
import { tabIcon, tabPath, tabsFor } from './nav';

/** Bottom tabs on phones and narrow tablets, like the prototype's phone app. */
export async function BottomTabs({ role }: { role: Role }) {
  const t = await getTranslations('nav.tabs');
  const label = (await getTranslations('shell'))('appSections');
  const tabs = tabsFor(role);
  const hrefs = tabs.map(tabPath);

  return (
    <nav
      aria-label={label}
      className="fixed inset-x-0 bottom-0 z-20 grid border-t border-line bg-surface px-1.5 pt-1.5 pb-[calc(10px+env(safe-area-inset-bottom))] wide:hidden"
      style={{ gridTemplateColumns: `repeat(${tabs.length}, minmax(0, 1fr))` }}
    >
      {tabs.map((tab) => (
        <NavLink
          key={tab}
          href={tabPath(tab)}
          siblings={hrefs}
          className={
            tab === 'new'
              ? 'mx-1 flex min-h-12 flex-col items-center justify-center gap-0.5 rounded-[10px] bg-ink text-[11.5px] font-semibold text-bg no-underline'
              : 'flex min-h-12 flex-col items-center justify-center gap-0.5 rounded-[10px] text-[11.5px] font-semibold text-muted no-underline aria-[current=page]:bg-surface-2 aria-[current=page]:text-ink'
          }
        >
          <Icon name={tabIcon(tab)} size={20} />
          <span>{t(tab)}</span>
        </NavLink>
      ))}
    </nav>
  );
}
