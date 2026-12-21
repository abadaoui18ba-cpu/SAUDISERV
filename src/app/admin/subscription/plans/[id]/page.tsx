import type { Metadata } from 'next';
import { getLocale, getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { PackForm } from '@/components/admin/PackForm';
import { DoneNote } from '@/components/admin/parts';
import { doneOf } from '@/components/admin/text';
import { BackLink } from '@/components/ui/BackLink';
import { buttonClass } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Chip } from '@/components/ui/Chip';
import { PageHeader } from '@/components/ui/PageHeader';
import { isFlexible } from '@/domain/packs';
import { formatDateTime } from '@/i18n/format';
import { localName } from '@/i18n/text';
import { shopsPerPack } from '@/server/admin/shops';
import { requireAdmin } from '@/server/admins';
import { packById, packDates } from '@/server/subscription';
import { retirePackAction } from '../../../actions';

type Param = string | string[] | undefined;
const one = (value: Param) => (Array.isArray(value) ? value[0] : value);

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const [pack, locale] = await Promise.all([packById((await params).id), getLocale()]);
  return { title: pack ? localName(locale, pack.nameAr, pack.nameEn) : (await getTranslations('admin.packs'))('title') };
}

/**
 * One plan (decisions 312 to 314): its form, the shops on it, and retiring it or bringing it back.
 * A plan is never deleted: shops and Khayt's record name it.
 */
export default async function PackPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ done?: Param }> }) {
  await requireAdmin();
  const [{ id }, search] = await Promise.all([params, searchParams]);
  const [pack, dates] = await Promise.all([packById(id), packDates(id)]);
  if (!pack || !dates) notFound();
  const [t, locale, shops] = await Promise.all([getTranslations('admin.packs'), getLocale(), shopsPerPack()]);
  const name = localName(locale, pack.nameAr, pack.nameEn);
  const on = shops.get(pack.id) ?? { all: 0, paying: 0 };

  return (
    <>
      <BackLink href="/admin/subscription" label={t('back')} />
      <PageHeader
        title={name}
        subtitle={[t('made', { date: formatDateTime(dates.createdAt, locale) }), t('changed', { date: formatDateTime(dates.updatedAt, locale) })].join(' · ')}
        actions={
          <div className="flex flex-wrap gap-1.5 pb-1">
            {pack.retired ? <Chip>{t('retired')}</Chip> : null}
            {!pack.retired && !pack.shown ? <Chip tone="tape">{t('hidden')}</Chip> : null}
            {isFlexible(pack) ? <Chip tone="info">{t('flexible')}</Chip> : null}
          </div>
        }
      />
      <DoneNote done={doneOf(one(search.done))} />
      <Card>
        <PackForm pack={pack} />
      </Card>
      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,380px),1fr))] items-start gap-4">
        <Card title={t('shopsOn')} titleId="admin-plan-shops">
          <p className="m-0">
            {on.all ? (
              <Link href={`/admin/shops?plan=${pack.id}`} prefetch={false} className="font-semibold text-info underline underline-offset-[3px]">
                {t('shopsCount', { count: on.all })}
              </Link>
            ) : (
              t('shopsCount', { count: 0 })
            )}
            {on.paying ? <span className="text-muted"> · {t('paying', { count: on.paying })}</span> : null}
          </p>
        </Card>
        <Card title={pack.retired ? t('form.restore') : t('form.retire')} titleId="admin-plan-retire">
          <p className="m-0 text-[13.5px] text-muted">{pack.retired ? t('form.restoreLead') : t('form.retireLead')}</p>
          <form action={retirePackAction.bind(null, pack.id, !pack.retired)}>
            <button type="submit" className={buttonClass('secondary')}>
              {pack.retired ? t('form.restore') : t('form.retire')}
            </button>
          </form>
        </Card>
      </div>
    </>
  );
}
