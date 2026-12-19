import type { Metadata } from 'next';
import { getLocale, getTranslations } from 'next-intl/server';
import { ButtonLink } from '@/components/ui/Button';
import { Card, DefinitionList } from '@/components/ui/Card';
import { Chip } from '@/components/ui/Chip';
import { Icon } from '@/components/ui/Icon';
import { formatSaudiPhone } from '@/domain/phone';
import { localName, ltr } from '@/i18n/text';
import { listBranches } from '@/server/branches';
import { requireSection } from '@/server/viewer';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('setup.tabs'))('branches') };
}

/** Branches and rules: a card per branch, then the shop's rules that apply today. */
export default async function BranchesPage({ searchParams }: { searchParams: Promise<{ added?: string }> }) {
  const viewer = await requireSection('settings');
  const [t, locale, branches] = await Promise.all([getTranslations(), getLocale(), listBranches(viewer)]);
  const added = (await searchParams).added === '1';

  return (
    <>
      <div className="flex flex-wrap items-center gap-3">
        {added ? (
          <p role="status" className="m-0 rounded-[10px] bg-good-bg px-3 py-2 font-semibold text-good">
            {t('branches.form.created')}
          </p>
        ) : null}
        <ButtonLink href="/settings/branches/new" variant="primary" className="ms-auto">
          <Icon name="plus" />
          {t('branches.add')}
        </ButtonLink>
      </div>
      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,380px),1fr))] items-start gap-4">
        {branches.map((b) => {
          const name = localName(locale, b.nameAr, b.nameEn);
          return (
            <Card
              key={b.id}
              title={
                <span className="inline-flex flex-wrap items-center gap-2">
                  {name}
                  {!b.active ? <Chip>{t('branches.closed')}</Chip> : null}
                </span>
              }
              actions={
                <ButtonLink href={`/settings/branches/${b.id}`} size="sm">
                  <Icon name="edit" size={16} />
                  {t('branches.edit')}
                  <span className="sr-only"> {name}</span>
                </ButtonLink>
              }
            >
              <DefinitionList
                items={[
                  { term: t('branches.kind'), value: t(`branches.kinds.${b.kind}`) },
                  { term: t('branches.phone'), value: b.phone ? ltr(formatSaudiPhone(b.phone)) : '–' },
                  { term: t('branches.address'), value: b.address ?? '–' },
                  { term: t('branches.people'), value: t('branches.peopleCount', { count: b.people }) },
                ]}
              />
            </Card>
          );
        })}
      </div>
      <Card title={t('branches.rules')}>
        <DefinitionList items={[{ term: t('branches.vat'), value: t('branches.vatValue') }]} />
      </Card>
    </>
  );
}
