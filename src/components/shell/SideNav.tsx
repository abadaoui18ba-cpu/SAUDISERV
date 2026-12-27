import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { Wordmark } from '@/components/brand/Wordmark';
import { Avatar } from '@/components/ui/Avatar';
import { Icon } from '@/components/ui/Icon';
import { MODULE_HOME, type ModuleName } from '@/domain/modules';
import type { Role } from '@/domain/roles';
import { NavLink } from './NavLink';
import { menuFor, MODULE_ICON, SECTION_ICON, SECTION_PATH } from './nav';

/**
 * The side menu on desktop: logo, then the sections in groups along a stitched seam, and at
 * the bottom the person signed in, with their account.
 */
export async function SideNav({ role, modules, person }: { role: Role; modules: readonly ModuleName[]; person: string }) {
  const t = await getTranslations();
  const groups = menuFor(role, modules).map((g) => ({
    key: g.key,
    items: [
      ...g.sections.map((s) => ({ key: s, href: SECTION_PATH[s], icon: SECTION_ICON[s], label: t(`nav.sections.${s}`) })),
      ...g.modules.flatMap((m) => { const home = MODULE_HOME[m]; return home ? [{ key: m, href: home.href, icon: MODULE_ICON[m], label: t(`activity.modules.${m}`) }] : []; }),
    ],
  }));
  const hrefs = groups.flatMap((g) => g.items.map((i) => i.href));

  return (
    <aside className="k-side sticky top-0 hidden h-dvh w-[236px] flex-none flex-col gap-[18px] overflow-y-auto border-e border-line px-3 py-[18px] wide:flex">
      <Link href="/" className="flex flex-col items-start gap-2.5 rounded-lg px-1.5 text-ink no-underline">
        <Wordmark className="block w-24" label={t('brand.home')} />
        <span className="block font-sans text-[10px] leading-none font-semibold tracking-[0.3em] text-muted" aria-hidden="true">
          {t('brand.latin')}
        </span>
      </Link>
      <nav aria-label={t('shell.sections')} className="k-seam flex flex-col gap-0.5">
        {groups.map((group) => (
          <div key={group.key} className="flex flex-col gap-0.5">
            <p
              id={`nav-${group.key}`}
              className="mx-2.5 mt-3 mb-1 text-[10.5px] font-bold tracking-[0.06em] text-side-muted uppercase in-[[lang=ar]]:text-[11.5px] in-[[lang=ar]]:tracking-normal"
            >
              {t(`nav.groups.${group.key}`)}
            </p>
            <ul aria-labelledby={`nav-${group.key}`} className="m-0 flex list-none flex-col gap-0.5 p-0">
              {group.items.map((item) => (
                <li key={item.key}>
                  <NavLink
                    href={item.href}
                    siblings={hrefs}
                    className="k-seam-link flex min-h-[42px] items-center gap-2.5 rounded-[10px] px-2.5 font-medium text-side-ink no-underline hover:bg-idle-bg aria-[current=page]:font-bold"
                  >
                    <Icon name={item.icon} className="flex-none" />
                    <span className="k-seam-label">{item.label}</span>
                  </NavLink>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </nav>
      <div className="mt-auto flex flex-col gap-1 border-t border-line pt-3">
        <Link
          href="/account"
          className="flex min-h-[46px] items-center gap-2.5 rounded-[10px] px-2 text-side-ink no-underline hover:bg-idle-bg"
        >
          <Avatar name={person} />
          <span className="flex min-w-0 flex-col leading-tight">
            <span className="truncate font-semibold">{person}</span>
            <span className="truncate text-[12px] text-side-muted">{t(`roles.${role}`)}</span>
          </span>
        </Link>
      </div>
    </aside>
  );
}
