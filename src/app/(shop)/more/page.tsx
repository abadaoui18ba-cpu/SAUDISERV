import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { signOutAction } from '@/app/(auth)/actions';
import { menuFor, MODULE_ICON, SECTION_ICON, SECTION_PATH } from '@/components/shell/nav';
import { Icon, type IconName } from '@/components/ui/Icon';
import { PageHeader } from '@/components/ui/PageHeader';
import { MODULE_HOME } from '@/domain/modules';
import { openModules } from '@/server/modules/gate';
import { requireViewer } from '@/server/viewer';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('nav'))('more') };
}

const ROW = 'flex min-h-14 w-full items-center gap-3 px-4 font-semibold text-ink no-underline hover:bg-surface-2';

function Row({ icon, label }: { icon: IconName; label: string }) {
  return (
    <>
      <Icon name={icon} size={20} />
      <span className="flex-1 text-start">{label}</span>
      <Icon name="next" className="text-muted rtl:-scale-x-100" />
    </>
  );
}

/** On phones: the whole menu of the role, grouped as in the side menu, then the account. */
export default async function MorePage() {
  const viewer = await requireViewer();
  const [t, modules] = await Promise.all([getTranslations(), openModules(viewer)]);
  return (
    <>
      <PageHeader title={t('nav.more')} />
      {menuFor(viewer.role, modules).map((group) => (
        <section key={group.key} className="flex flex-col gap-2">
          <h2 className="k-sec m-0 text-[15px] font-bold">{t(`nav.groups.${group.key}`)}</h2>
          <ul className="m-0 flex list-none flex-col overflow-hidden rounded-card border border-line bg-surface p-0">
            {group.sections.map((section) => (
              <li key={section} className="border-b border-line last:border-b-0">
                <Link href={SECTION_PATH[section]} className={ROW}>
                  <Row icon={SECTION_ICON[section]} label={t(`nav.sections.${section}`)} />
                </Link>
              </li>
            ))}
            {group.modules.map((name) => (
              <li key={name} className="border-b border-line last:border-b-0">
                <Link href={MODULE_HOME[name]?.href ?? '/more'} className={ROW}>
                  <Row icon={MODULE_ICON[name]} label={t(`activity.modules.${name}`)} />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ))}
      <ul className="m-0 flex list-none flex-col overflow-hidden rounded-card border border-line bg-surface p-0">
        <li className="border-b border-line">
          <Link href="/account" className={ROW}>
            <Row icon="user" label={t('shell.account')} />
          </Link>
        </li>
        <li>
          <form action={signOutAction}>
            <button type="submit" className={`${ROW} cursor-pointer border-0 bg-transparent`}>
              <Row icon="exit" label={t('shell.signOut')} />
            </button>
          </form>
        </li>
      </ul>
    </>
  );
}
