import type { Metadata } from 'next';
import { getLocale, getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { ActionForm, FormMessage } from '@/components/forms/ActionForm';
import { SubmitButton, TextField } from '@/components/forms/fields';
import { StepFields } from '@/components/modules/stock/StepFields';
import { BackLink } from '@/components/ui/BackLink';
import { ButtonLink } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Note } from '@/components/ui/Note';
import { PageHeader } from '@/components/ui/PageHeader';
import { keepsStock } from '@/domain/modules/stock/access';
import { NEED_STEPS_MAX } from '@/domain/modules/stock/need';
import { canManageShop } from '@/domain/roles';
import { localName } from '@/i18n/text';
import { needList } from '@/server/modules/stock/needs';
import { requireModule } from '@/server/viewer';
import { saveNeedsAction } from '../actions';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('stock'))('needs.title') };
}

/** How many metres each garment takes, as the shop cuts it: everything the stock works out starts from these. */
export default async function NeedsPage({ searchParams }: { searchParams: Promise<{ done?: string | string[] }> }) {
  const viewer = await requireModule('stock');
  if (!keepsStock(viewer.role)) notFound();
  const [garments, { done }, locale, t] = await Promise.all([needList(viewer), searchParams, getLocale(), getTranslations('stock')]);
  return (
    <>
      <BackLink href="/stock?tab=cloth" label={t('tabs.cloth')} />
      <PageHeader title={t('needs.title')} subtitle={t('needs.lead')} />
      {/* A new shop has nothing here to type metres for until its catalog has a garment. */}
      {garments.length ? null : (
        <Card>
          <p className="m-0">{t(canManageShop(viewer.role) ? 'needs.noGarments' : 'needs.noGarmentsAsk')}</p>
          {canManageShop(viewer.role) ? (
            <ButtonLink href="/settings/catalog" variant="primary" className="self-start">
              {t('needs.catalog')}
            </ButtonLink>
          ) : null}
        </Card>
      )}
      {done === 'saved' ? (
        <Note tone="good" icon="check">
          <span role="status">{t('needs.saved')}</span>
        </Note>
      ) : null}
      {garments.length ? (
        <ActionForm action={saveNeedsAction} className="flex flex-col gap-4">
          <div className="grid items-start gap-4 wide:grid-cols-2">
            {garments.map((g) => (
              <Card key={g.garmentTypeId} title={<bdi>{localName(locale, g.nameAr, g.nameEn)}</bdi>}>
                <TextField name={`metres:${g.garmentTypeId}`} label={t('needs.metres')} hint={g.kind === 'other' ? undefined : t('needs.metresHint')} defaultValue={g.metres} inputMode="decimal" dir="ltr" autoComplete="off" maxLength={8} className="max-w-[240px]" />
                {/* Only a thobe's length is measured, so only a thobe's cloth can follow it. */}
                {g.kind === 'other' ? null : (
                  <details open={g.steps.length > 0} className="flex flex-col gap-2">
                    <summary className="min-h-10 cursor-pointer content-center font-semibold max-wide:min-h-11">{t('fields.shorter')}</summary>
                    <p className="m-0 mb-2 text-[12.5px] text-muted">{t('needs.stepsHint')}</p>
                    <StepFields garmentId={g.garmentTypeId} steps={g.steps} rows={NEED_STEPS_MAX} />
                  </details>
                )}
              </Card>
            ))}
          </div>
          <p className="m-0 text-muted">{t('needs.empty')}</p>
          <FormMessage />
          <SubmitButton className="self-start">{t('needs.save')}</SubmitButton>
        </ActionForm>
      ) : null}
    </>
  );
}
