import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { menuFor, SECTION_ICON, SECTION_PATH } from '@/components/shell/nav';
import { Icon } from '@/components/ui/Icon';
import { PageHeader } from '@/components/ui/PageHeader';
import { requireViewer } from '@/server/viewer';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('nav'))('more') };
}

/** On phones: the whole menu of the role, grouped as in the side menu. */
export default async function MorePage() {
  const viewer = await requireViewer();
  const t = await getTranslations('nav');
  return (
    <>
      <PageHeader title={t('more')} />
      {menuFor(viewer.role).map((group) => (
        <section key={group.key} className="flex flex-col gap-2">
          <h2 className="k-sec m-0 text-[15px] font-bold">{t(`groups.${group.key}`)}</h2>
          <ul className="m-0 flex list-none flex-col overflow-hidden rounded-card border border-line bg-surface p-0">
            {group.sections.map((section) => (
              <li key={section} className="border-b border-line last:border-b-0">
                <Link
                  href={SECTION_PATH[section]}
                  className="flex min-h-14 items-center gap-3 px-4 font-semibold text-ink no-underline hover:bg-surface-2"
                >
                  <Icon name={SECTION_ICON[section]} size={20} />
                  <span className="flex-1">{t(`sections.${section}`)}</span>
                  <Icon name="next" className="text-muted rtl:-scale-x-100" />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </>
  );
}
